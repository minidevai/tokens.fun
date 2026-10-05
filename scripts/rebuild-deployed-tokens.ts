/**
 * Rebuild deployed_tokens from the chain (used for the 2026-10-05 move from Neon to Railway Postgres).
 *
 * Sources of token addresses (deduped):
 *   1. fee_events: every token that ever paid a tokens.fun platform wallet (run the fee indexer first).
 *   2. EarnKit projects' tokens.fun links (EARNKIT_DATABASE_URL, optional).
 *   3. Extra addresses passed on the command line: `npx tsx scripts/rebuild-deployed-tokens.ts 0xabc… 0xdef…`
 *
 * For each token it finds the Clanker LP locker that holds it (tokenRewards), keeps it only if the platform
 * slot (index 0) pays one of our platform wallets (or it is MINI), then reads ERC20 + Clanker token metadata
 * and the creation transaction (Blockscout, no API key). Idempotent: existing token_address rows are skipped.
 *
 * Env: DATABASE_URL, ADMIN_WALLET_ADDRESS (+ PLATFORM_WALLETS_EXTRA), BASE_RPC_URL, ROBINHOOD_RPC_URL,
 *      ARBITRUM_RPC_URL, EARNKIT_DATABASE_URL (optional)
 */
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

import { randomUUID } from "node:crypto";
import { createPublicClient, http, parseAbi, getAddress, keccak256, encodeAbiParameters, type Address } from "viem";
import postgres from "postgres";

const RPC_ENV: Record<number, string> = { 8453: "BASE_RPC_URL", 4663: "ROBINHOOD_RPC_URL", 42161: "ARBITRUM_RPC_URL" };
const BLOCKSCOUT: Record<number, string> = {
  8453: "https://base.blockscout.com",
  4663: "https://robinhoodchain.blockscout.com",
  42161: "https://arbitrum.blockscout.com",
};
const TOKEN_URL = /tokens\.fun\/coin\/(0x[0-9a-fA-F]{40})/;
const ZERO = "0x0000000000000000000000000000000000000000";

const LOCKER_ABI = parseAbi([
  "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }",
  "struct TokenRewardInfo { address token; PoolKey poolKey; uint256 positionId; uint256 numPositions; uint16[] rewardBps; address[] rewardAdmins; address[] rewardRecipients; }",
  "function tokenRewards(address token) view returns (TokenRewardInfo)",
]);
const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
]);
const CLANKER_TOKEN_ABI = parseAbi([
  "function admin() view returns (address)",
  "function originalAdmin() view returns (address)",
  "function imageUrl() view returns (string)",
  "function metadata() view returns (string)",
  "function context() view returns (string)",
]);

async function main() {
  const { CLANKER_FEE_CHAINS, MINI_TOKEN, platformWallets } = await import("../lib/fees/config");
  const { getChain } = await import("../lib/chains/registry");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const sql = postgres(process.env.DATABASE_URL, { max: 2, prepare: false });
  const platforms = new Set(platformWallets().map((w: string) => w.toLowerCase()));
  const clients = new Map<number, ReturnType<typeof createPublicClient>>();
  const client = (chainId: number) => {
    if (!clients.has(chainId)) {
      const url = process.env[RPC_ENV[chainId]];
      if (!url) throw new Error(`${RPC_ENV[chainId]} is not set`);
      clients.set(chainId, createPublicClient({ chain: getChain(chainId).viemChain, transport: http(url, { timeout: 60_000 }) }));
    }
    return clients.get(chainId)!;
  };

  // 1. candidates: (chainId | null, address)
  const candidates = new Map<string, number | null>();
  for (const r of await sql`SELECT DISTINCT chain_id, lower(token_address) AS a FROM fee_events WHERE token_address IS NOT NULL`) {
    candidates.set(String(r.a), Number(r.chain_id));
  }
  const fromFees = candidates.size;
  let fromEarnkit = 0;
  if (process.env.EARNKIT_DATABASE_URL) {
    const ek = postgres(process.env.EARNKIT_DATABASE_URL, { max: 1, prepare: false });
    for (const r of await ek`SELECT token_url FROM projects WHERE token_url IS NOT NULL`) {
      const m = TOKEN_URL.exec(String(r.token_url));
      if (m && !candidates.has(m[1].toLowerCase())) {
        candidates.set(m[1].toLowerCase(), null);
        fromEarnkit++;
      }
    }
    await ek.end();
  }
  for (const a of process.argv.slice(2)) if (/^0x[0-9a-fA-F]{40}$/.test(a) && !candidates.has(a.toLowerCase())) candidates.set(a.toLowerCase(), null);
  const existing = new Set((await sql`SELECT lower(token_address) AS a FROM deployed_tokens`).map((r) => String(r.a)));
  console.log(`[rebuild] candidates: ${candidates.size} (fee_events ${fromFees}, earnkit ${fromEarnkit}, args ${process.argv.length - 2}); already present: ${existing.size}`);

  const report = { inserted: 0, skippedExisting: 0, notOurs: 0, notFound: 0, errors: [] as string[] };
  for (const [addr, knownChain] of candidates) {
    if (existing.has(addr)) {
      report.skippedExisting++;
      continue;
    }
    try {
      const chains = knownChain ? CLANKER_FEE_CHAINS.filter((c) => c.chainId === knownChain) : CLANKER_FEE_CHAINS;
      let found: { chainId: number; locker: string; info: { poolKey: { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string }; rewardBps: readonly number[]; rewardAdmins: readonly string[]; rewardRecipients: readonly string[] } } | null = null;
      for (const c of chains) {
        for (const locker of c.lockers) {
          try {
            const info = (await client(c.chainId).readContract({ address: getAddress(locker), abi: LOCKER_ABI, functionName: "tokenRewards", args: [getAddress(addr)] })) as unknown as {
              token: string; poolKey: { currency0: string; currency1: string; fee: number; tickSpacing: number; hooks: string }; rewardBps: readonly number[]; rewardAdmins: readonly string[]; rewardRecipients: readonly string[];
            };
            if (info.token && info.token.toLowerCase() === addr) {
              found = { chainId: c.chainId, locker, info };
              break;
            }
          } catch {
            /* not on this locker */
          }
        }
        if (found) break;
      }
      if (!found) {
        report.notFound++;
        continue;
      }
      const slot0 = (found.info.rewardRecipients[0] ?? "").toLowerCase();
      if (addr !== MINI_TOKEN && !platforms.has(slot0)) {
        report.notOurs++;
        continue;
      }
      const c = client(found.chainId);
      const t = getAddress(addr) as Address;
      const read = async <T,>(abi: typeof ERC20_ABI | typeof CLANKER_TOKEN_ABI, fn: string): Promise<T | null> => {
        try {
          return (await c.readContract({ address: t, abi, functionName: fn as never })) as T;
        } catch {
          return null;
        }
      };
      const [name, symbol, decimals, totalSupply, admin, originalAdmin, imageUrl, metadata, context] = await Promise.all([
        read<string>(ERC20_ABI, "name"), read<string>(ERC20_ABI, "symbol"), read<number>(ERC20_ABI, "decimals"), read<bigint>(ERC20_ABI, "totalSupply"),
        read<string>(CLANKER_TOKEN_ABI, "admin"), read<string>(CLANKER_TOKEN_ABI, "originalAdmin"), read<string>(CLANKER_TOKEN_ABI, "imageUrl"),
        read<string>(CLANKER_TOKEN_ABI, "metadata"), read<string>(CLANKER_TOKEN_ABI, "context"),
      ]);
      // creation tx (Blockscout v2, no key)
      let txHash = ZERO.padEnd(66, "0");
      let deployer = (admin ?? ZERO).toLowerCase();
      let blockNumber: bigint | null = null;
      try {
        const r = await fetch(`${BLOCKSCOUT[found.chainId]}/api/v2/addresses/${t}`, { signal: AbortSignal.timeout(20_000) });
        const j = (await r.json()) as { creation_transaction_hash?: string; creation_tx_hash?: string };
        const h = j.creation_transaction_hash ?? j.creation_tx_hash;
        if (h) {
          txHash = h.toLowerCase();
          const tx = await c.getTransaction({ hash: h as `0x${string}` });
          deployer = tx.from.toLowerCase();
          blockNumber = tx.blockNumber ?? null;
        }
      } catch {
        /* creation tx unknown: keep placeholders */
      }
      const owner = (admin ?? deployer).toLowerCase();
      const [u] = await sql`
        INSERT INTO users (id, wallet_address, created_at, updated_at) VALUES (${`wallet:${owner}`}, ${owner}, now(), now())
        ON CONFLICT (wallet_address) DO UPDATE SET updated_at = users.updated_at RETURNING id`;
      let ctx: { interface?: string; platform?: string; id?: string } = {};
      try {
        ctx = context ? JSON.parse(context) : {};
      } catch {
        /* non-JSON context */
      }
      const pk = found.info.poolKey;
      const paired = pk.currency0.toLowerCase() === addr ? pk.currency1 : pk.currency0;
      // Uniswap v4 PoolId = keccak256(abi.encode(PoolKey))
      const poolId = keccak256(encodeAbiParameters(
        [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
        [getAddress(pk.currency0), getAddress(pk.currency1), Number(pk.fee), Number(pk.tickSpacing), getAddress(pk.hooks)],
      ));
      const recipients = found.info.rewardRecipients.map((r, i) => ({ recipient: r.toLowerCase(), admin: (found!.info.rewardAdmins[i] ?? "").toLowerCase(), bps: Number(found!.info.rewardBps[i] ?? 0) }));
      await sql`
        INSERT INTO deployed_tokens (id, user_id, token_address, name, symbol, decimals, total_supply, chain_id, protocol, tx_hash, block_number,
          deployer_address, token_admin, original_admin, image_url, metadata, paired_token, pool_id, pool_hook, locker, reward_recipients,
          context, context_interface, context_platform, context_id, created_at, updated_at)
        VALUES (${randomUUID()}, ${String(u.id)}, ${addr}, ${(name ?? "Unknown").slice(0, 255)}, ${(symbol ?? "???").slice(0, 20)}, ${Number(decimals ?? 18)},
          ${totalSupply === null ? null : totalSupply.toString()}, ${found.chainId}, 'clanker', ${txHash}, ${blockNumber === null ? null : blockNumber.toString()},
          ${deployer}, ${owner}, ${originalAdmin ? originalAdmin.toLowerCase() : null}, ${imageUrl || null}, ${metadata || null}, ${paired.toLowerCase()}, ${poolId},
          ${pk.hooks.toLowerCase()}, ${found.locker.toLowerCase()}, ${sql.json(recipients)}, ${context || null}, ${ctx.interface?.slice(0, 100) ?? null},
          ${ctx.platform?.slice(0, 50) ?? null}, ${ctx.id ?? null}, now(), now())
        ON CONFLICT (token_address) DO NOTHING`;
      report.inserted++;
      console.log(`[rebuild] + ${found.chainId} ${symbol ?? "?"} ${addr}`);
    } catch (e) {
      report.errors.push(`${addr}: ${(e as Error).message.slice(0, 160)}`);
    }
  }
  console.log(`[rebuild] done ${JSON.stringify(report)}`);
  await sql.end();
  process.exit(report.errors.length ? 1 : 0);
}

main().catch((err) => {
  console.error(`[rebuild] fatal: ${(err as Error).message}`);
  process.exit(1);
});
