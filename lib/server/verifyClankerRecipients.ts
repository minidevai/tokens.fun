/**
 * Lightweight, server-side verification of a Clanker token's on-chain reward
 * recipients. The client-signed create flow builds the reward split in the
 * browser; without this, a modified client could deploy paying 100% to itself
 * and still get listed with an honest-looking split in our DB.
 *
 * This does ONE bounded read — `tokenRewards(token)` on the fee-conversion locker
 * — and confirms the platform + MINI-buyback wallets are on-chain recipients at
 * (at least) their expected bps. It also re-derives the protocol from the pool
 * hook, so `protocol` is never trusted from the request body.
 *
 * Trust vs availability: a SUCCESSFUL read that shows the platform slot missing
 * is rejected (that's a real bypass). An RPC failure fails OPEN (returns
 * `verified:false` without blocking) + should be alerted — the old multi-read
 * verifier was removed for hammering public RPCs and blocking launches.
 */
import {
  createPublicClient,
  http,
  getAddress,
  encodeAbiParameters,
  keccak256,
  type Address,
  type Hex,
} from "viem";
import { getChain } from "@/lib/chains/registry";
import { defaultNumeraire, getNumeraire } from "@/lib/launch/numeraires";
import {
  priceNumeraireChecked,
  poolUnitPrice,
  rawToWholeUnits,
} from "@/lib/launch/numerairePrice";

/** A Uniswap V4 PoolKey (as returned by the Clanker locker's tokenRewards). */
export interface V4PoolKey {
  currency0: string;
  currency1: string;
  fee: number | bigint;
  tickSpacing: number | bigint;
  hooks: string;
}

/**
 * The Uniswap V4 pool id = keccak256(abi.encode(PoolKey)). This is the identifier
 * GeckoTerminal (and every V4 indexer) uses to key a pool — we store it as the
 * token's `poolId` so the chart embed resolves. Verified to reproduce MINI's
 * on-chain pool id exactly.
 */
export function computeV4PoolId(k: V4PoolKey): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" },
        { type: "address" },
        { type: "uint24" },
        { type: "int24" },
        { type: "address" },
      ],
      [
        getAddress(k.currency0),
        getAddress(k.currency1),
        Number(k.fee),
        Number(k.tickSpacing),
        getAddress(k.hooks),
      ],
    ),
  );
}

// Expected minimums (of the post-20%-cut pool). Platform is 5000 (no referral) or
// 4500 (referral); MINI is 1000. We require at least these to catch a stripped split.
const MIN_PLATFORM_BPS = 4500;
const MIN_MINI_BPS = 1000;

/** Hooks accepted as a Clanker dynamic-fee pool for a chain: the chain's registered
 *  dynamic hook, plus a legacy alt hook on Base for older tokens. */
function knownClankerHooks(chainId: number): Set<string> {
  const hooks = [getChain(chainId).poolHook.toLowerCase()];
  if (chainId === 8453) hooks.push("0x34a45c6b61876d739400bd71228cbcbd4f53e8cc");
  return new Set(hooks);
}

const tokenRewardsAbi = [
  {
    type: "function",
    name: "tokenRewards",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "token", type: "address" },
          {
            name: "poolKey",
            type: "tuple",
            components: [
              { name: "currency0", type: "address" },
              { name: "currency1", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
            ],
          },
          { name: "positionId", type: "uint256" },
          { name: "numPositions", type: "uint256" },
          { name: "rewardBps", type: "uint16[]" },
          { name: "rewardAdmins", type: "address[]" },
          { name: "rewardRecipients", type: "address[]" },
        ],
      },
    ],
  },
] as const;

export type ClankerRecipientCheck =
  | { verified: true; protocol: "clanker"; poolHook: Address; poolId: `0x${string}` }
  // Not a Clanker token (hook isn't a Clanker hook / no reward config) — treat as Doppler, don't reject.
  | { verified: false; notClanker: true }
  // Read failed (RPC/network) — fail open, don't block.
  | { verified: false; rpcError: true; reason: string }
  // A genuine Clanker token whose platform/MINI slot was stripped — reject.
  | { verified: false; reason: string };

function client(chainId: number) {
  const c = getChain(chainId);
  return createPublicClient({ chain: c.viemChain, transport: http(c.rpcUrl, { timeout: 15_000 }) });
}

export async function verifyClankerRecipients(
  tokenAddress: string,
  platformWallet: string | undefined,
  miniWallet: string | undefined,
  chainId: number = 8453,
  // Retry the locker read to survive RPC propagation lag right after a deploy.
  // Opt-in (default 0) so page-render callers pay no latency; the save path passes
  // retries so a freshly-deployed token's poolId + protocol are captured then and
  // there instead of failing open to null/Doppler.
  opts: { retries?: number; retryDelayMs?: number } = {},
): Promise<ClankerRecipientCheck> {
  if (!platformWallet || !miniWallet) {
    // Can't verify without the expected wallets configured — fail open, don't block.
    return { verified: false, rpcError: true, reason: "platform/mini wallet not configured" };
  }
  const retries = Math.max(0, opts.retries ?? 0);
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  let info:
    | { poolKey: V4PoolKey; rewardBps: readonly number[]; rewardRecipients: readonly string[] }
    | undefined;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      info = (await client(chainId).readContract({
        address: getChain(chainId).clankerLocker,
        abi: tokenRewardsAbi,
        functionName: "tokenRewards",
        args: [getAddress(tokenAddress)],
      })) as typeof info;
      lastErr = undefined;
      break;
    } catch (err) {
      // Right after a deploy the locker registration may not have propagated to
      // this RPC node yet — a revert OR a network error here is usually transient,
      // so retry both before concluding the token isn't a Clanker token.
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, retryDelayMs));
    }
  }
  if (!info) {
    // A revert means the token isn't registered in the Clanker locker → not a
    // Clanker token (e.g. a legacy Doppler token). A network error is a genuine
    // RPC failure. Distinguish by the error shape so we don't wrongly reject a
    // Doppler token OR wrongly pass a Clanker token during an outage.
    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    const looksLikeRevert = /revert|execution reverted|returned no data|0x$/i.test(msg);
    if (looksLikeRevert) return { verified: false, notClanker: true };
    return { verified: false, rpcError: true, reason: `on-chain read failed: ${msg}` };
  }

  const hook = info.poolKey?.hooks?.toLowerCase();
  // No reward config / non-Clanker hook → not a Clanker token, treat as Doppler.
  if (!hook || hook === "0x0000000000000000000000000000000000000000" || info.rewardRecipients.length === 0) {
    return { verified: false, notClanker: true };
  }
  if (!knownClankerHooks(chainId).has(hook)) {
    return { verified: false, notClanker: true };
  }

  const platform = platformWallet.toLowerCase();
  const mini = miniWallet.toLowerCase();
  const bpsByRecipient = new Map<string, number>();
  for (let i = 0; i < info.rewardRecipients.length; i++) {
    const r = info.rewardRecipients[i]?.toLowerCase();
    if (r) bpsByRecipient.set(r, (bpsByRecipient.get(r) ?? 0) + Number(info.rewardBps[i] ?? 0));
  }

  const platformBps = bpsByRecipient.get(platform) ?? 0;
  const miniBps = bpsByRecipient.get(mini) ?? 0;
  if (platformBps < MIN_PLATFORM_BPS) {
    return {
      verified: false,
      reason: `platform wallet has ${platformBps}bps on-chain (expected >= ${MIN_PLATFORM_BPS})`,
    };
  }
  if (miniBps < MIN_MINI_BPS) {
    return {
      verified: false,
      reason: `MINI buyback wallet has ${miniBps}bps on-chain (expected >= ${MIN_MINI_BPS})`,
    };
  }

  return {
    verified: true,
    protocol: "clanker",
    poolHook: getAddress(hook),
    poolId: computeV4PoolId(info.poolKey),
  };
}

/**
 * Read a Clanker token's V4 pool id straight from the on-chain locker. Used by the
 * gas-wallet deploy path (/api/v1/deploy), which builds the reward split itself and
 * so doesn't run verifyClankerRecipients. Returns null if the token isn't a Clanker
 * token or the read fails (chart just stays unavailable — never blocks the deploy).
 */
export async function readClankerPoolId(
  tokenAddress: string,
  chainId: number = 8453,
  // Retry through RPC propagation lag when reading right after a deploy (opt-in).
  opts: { retries?: number; retryDelayMs?: number } = {},
): Promise<`0x${string}` | null> {
  const retries = Math.max(0, opts.retries ?? 0);
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const info = (await client(chainId).readContract({
        address: getChain(chainId).clankerLocker,
        abi: tokenRewardsAbi,
        functionName: "tokenRewards",
        args: [getAddress(tokenAddress)],
      })) as { poolKey: V4PoolKey };
      const hook = info.poolKey?.hooks?.toLowerCase();
      if (!hook || hook === "0x0000000000000000000000000000000000000000") {
        // Registered but no hook yet, or genuinely not Clanker — retry once more in
        // case it's propagation lag, otherwise give up (chart stays unavailable).
        if (attempt < retries) { await new Promise((r) => setTimeout(r, retryDelayMs)); continue; }
        return null;
      }
      return computeV4PoolId(info.poolKey);
    } catch {
      if (attempt < retries) { await new Promise((r) => setTimeout(r, retryDelayMs)); continue; }
      return null;
    }
  }
  return null;
}

const slot0Abi = [
  {
    type: "function",
    name: "getSlot0",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "protocolFee", type: "uint24" },
      { name: "lpFee", type: "uint24" },
    ],
  },
] as const;
const totalSupplyAbi = [
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
] as const;

/** Launched tokens are DERC20/Clanker ERC20s — always 18 decimals. */
const LAUNCHED_TOKEN_DECIMALS = 18;

/**
 * Launch-time market cap from a pool's initial price, in BOTH the pool's own
 * numeraire and in ETH.
 *
 * Two things used to be assumed here and both are wrong off a WETH pair:
 *  1. currency ordering was decided against WETH's address, so a token that
 *     sorts on the other side of the ACTUAL numeraire got the price inverted;
 *  2. "both 18 decimals" — a 6-decimal numeraire is off by 1e12.
 *
 * `mcapEth` is the honest ETH figure (numeraire mcap x ETH per numeraire unit),
 * which is what the `starting_market_cap` column and every reader of it mean.
 * It fails closed: no numeraire price, no number.
 */
export function computeStartingMarketCap({
  sqrtPriceX96,
  tokenAddress,
  totalSupplyRaw,
  numeraireAddress,
  numeraireDecimals,
  numeraireEthPerUnit,
  tokenDecimals = LAUNCHED_TOKEN_DECIMALS,
}: {
  sqrtPriceX96: bigint;
  tokenAddress: string;
  totalSupplyRaw: bigint;
  numeraireAddress: string;
  numeraireDecimals: number;
  /** ETH per one whole numeraire unit; null when unknown (=> null result). */
  numeraireEthPerUnit: number | null;
  tokenDecimals?: number;
}): { mcapNumeraire: number; mcapEth: number } | null {
  if (numeraireEthPerUnit === null || !(numeraireEthPerUnit > 0)) return null;

  const numerairePerToken = poolUnitPrice({
    sqrtPriceX96,
    baseAddress: tokenAddress,
    baseDecimals: tokenDecimals,
    quoteAddress: numeraireAddress,
    quoteDecimals: numeraireDecimals,
  });
  if (numerairePerToken === null) return null;

  const supplyTokens = rawToWholeUnits(totalSupplyRaw, tokenDecimals);
  const mcapNumeraire = numerairePerToken * supplyTokens;
  const mcapEth = mcapNumeraire * numeraireEthPerUnit;
  if (!Number.isFinite(mcapNumeraire) || mcapNumeraire <= 0) return null;
  if (!Number.isFinite(mcapEth) || mcapEth <= 0) return null;
  return { mcapNumeraire, mcapEth };
}

/**
 * Launch-time market cap in ETH, read right after deploy from the pool's initial
 * price. Float math is fine here (display-only). Returns a string for DB storage,
 * or null on any read failure (chart/mcap just stays "—").
 *
 * `numeraireAddress` defaults to the chain's WETH, so every existing caller keeps
 * byte-identical behaviour and pays no extra RPC call. A non-WETH numeraire is
 * priced through the registry (`priceSource`) and converted to ETH here, so the
 * stored value is ALWAYS ETH — the `startingMarketCapEth` field never silently
 * changes unit. A numeraire that is not allow-listed, or whose price cannot be
 * established, returns null rather than a number in the wrong unit.
 */
export async function readStartingMarketCapEth(
  tokenAddress: string,
  poolId: string,
  chainId: number = 8453,
  numeraireAddress?: string | null,
): Promise<string | null> {
  try {
    const c = getChain(chainId);
    const numeraire = numeraireAddress
      ? getNumeraire(chainId, numeraireAddress)
      : defaultNumeraire(chainId);
    if (!numeraire) return null;

    const pc = client(chainId);
    const [slot0, supply, ethPerUnit] = await Promise.all([
      pc.readContract({
        address: c.uniStateView,
        abi: slot0Abi,
        functionName: "getSlot0",
        args: [poolId as Hex],
      }) as Promise<readonly [bigint, number, number, number]>,
      pc.readContract({
        address: getAddress(tokenAddress),
        abi: totalSupplyAbi,
        functionName: "totalSupply",
      }) as Promise<bigint>,
      // WETH short-circuits to 1 with no RPC; only a pool-priced numeraire costs
      // a (cached) TWAP read.
      priceNumeraireChecked(numeraire),
    ]);

    const result = computeStartingMarketCap({
      sqrtPriceX96: slot0[0],
      tokenAddress,
      totalSupplyRaw: supply,
      numeraireAddress: numeraire.address,
      numeraireDecimals: numeraire.decimals,
      numeraireEthPerUnit: ethPerUnit?.ethPerUnit ?? null,
    });
    return result ? result.mcapEth.toString() : null;
  } catch {
    return null;
  }
}
