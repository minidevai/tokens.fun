import { NextRequest, NextResponse } from "next/server";
import { FEE_CONFIGS } from "clanker-sdk";
import { createWalletClient, createPublicClient, getAddress, isAddress, zeroAddress, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { nanoid } from "nanoid";
import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { buildEarnKitRewardRecipients, EARNKIT_REWARD_BPS } from "@/lib/launch/clankerRewards";
import { buildClankerConfig } from "@/lib/launch/clankerConfig";
import { deployClankerToken } from "@/lib/launch/clankerDeploy";
import { broadcastTxHash, isTimeoutError } from "@/lib/launch/deployErrors";
import { readClankerPoolId } from "@/lib/server/clankerPool";
import { resolveTokenPoolId } from "@/lib/launch/poolId";
import { defaultNumeraire } from "@/lib/launch/numeraires";
import { getChain } from "@/lib/chains/registry";
import { chainTransport } from "@/lib/launch/chainRpc";
import { sanitizeSocialUrls } from "@/lib/validation/appUrl";
import { handleFromTwitterUrl } from "@/lib/launch/twitterHandle";
import { deployCaller } from "@/lib/auth/deployKey";
import { db } from "@/db";
import { deployedTokens, users } from "@/db/schema";

/**
 * EarnKit's launch rail (v3, 2026-10-28). Only EarnKit's key can launch, only on Base, against WETH, with the
 * split Safe 60 / creator 40 of the 80% after Clanker's 20%. The gas wallet pays for the deploy.
 *
 * EarnKit matches some 503 `error` strings exactly to decide whether a retry is safe ("Pending transactions
 * detected. Try again in a few minutes.", "Server configuration error", "EarnKit fee split isn't configured").
 * Keep them word for word.
 */

const BASE_CHAIN_ID = 8453;
const MAX_LAUNCHES_PER_WALLET_PER_DAY = 10;
const ROLLING_DAY_MS = 24 * 60 * 60 * 1000;

interface DeployRequest {
  name: string;
  symbol: string;
  creatorWallet: string;
  /** EarnKit-served metadata (https) or ipfs. */
  tokenURI: string;
  /** Omitted or 8453. Anything else is a 400. */
  chainId?: number;
  description?: string;
  imageUrl?: string;
  website?: string;
  twitter?: string;
  appUrl?: string;
}

/**
 * Launches from this server run one at a time: the gas wallet has one nonce sequence, so the pending-tx check
 * and the deploy must not interleave. A module-level promise chain; a failed launch never blocks the next.
 */
let launchQueue: Promise<unknown> = Promise.resolve();
function oneLaunchAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = launchQueue.then(fn, fn);
  launchQueue = run.catch(() => undefined);
  return run;
}

/** 502 for a deploy whose outcome is unknown: it may have minted, so EarnKit must keep the claim (no minted:false). */
function statusUnknown(message: string, txHash?: Hex | null) {
  return NextResponse.json(
    { error: "Deployment status unknown", message, ...(txHash ? { txHash } : {}) },
    { status: 502 },
  );
}

const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, minted: false, ...extra }, { status });

/**
 * 503 for a failure before the deploy was sent: nothing minted, so EarnKit releases the claim and retries.
 * "Server configuration error" is one of EarnKit's known pre-mint 503 strings.
 */
const preMint = (message: string) => fail(503, "Server configuration error", { message });

/** 429 for the per-wallet cap: `retry_after` both as an ISO time and as seconds, plus the Retry-After header. */
function rateLimited(retryAt: Date) {
  const seconds = Math.max(0, Math.ceil((retryAt.getTime() - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: `EarnKit daily launch limit reached (${MAX_LAUNCHES_PER_WALLET_PER_DAY}/wallet/day). Try again after ${retryAt.toISOString()}.`,
      retry_after: { at: retryAt.toISOString(), seconds },
      minted: false,
    },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

type Prepared = {
  existingUser: typeof users.$inferSelect | undefined;
  chain: ReturnType<typeof getChain>;
  publicClient: ReturnType<typeof createPublicClient>;
  walletClient: ReturnType<typeof createWalletClient>;
  rewardRecipients: ReturnType<typeof buildEarnKitRewardRecipients>;
  config: ReturnType<typeof buildClankerConfig>;
};

/** The pre-mint steps: rate limit, clients, split, config. Returns the 429 itself when the wallet is capped. */
async function prepareLaunch({
  account,
  safe,
  creator,
  wallet,
  body,
}: {
  account: ReturnType<typeof privateKeyToAccount>;
  safe: Address;
  creator: Address;
  wallet: string;
  body: DeployRequest;
}): Promise<Prepared | NextResponse> {
  const existingUser = (
    await db.select().from(users).where(sql`lower(${users.walletAddress}) = ${wallet}`).limit(1)
  )[0];

  // Rolling 24h cap per creator wallet, counting EarnKit launches only.
  if (existingUser) {
    const window = and(
      eq(deployedTokens.userId, existingUser.id),
      eq(deployedTokens.source, "earnkit"),
      gte(deployedTokens.createdAt, new Date(Date.now() - ROLLING_DAY_MS)),
    );
    const total = (await db.select({ total: count() }).from(deployedTokens).where(window))[0]?.total ?? 0;
    if (total >= MAX_LAUNCHES_PER_WALLET_PER_DAY) {
      // The next slot opens when the oldest launch in the window turns 24h old.
      const oldest = (
        await db
          .select({ createdAt: deployedTokens.createdAt })
          .from(deployedTokens)
          .where(window)
          .orderBy(asc(deployedTokens.createdAt))
          .limit(1)
      )[0]?.createdAt;
      return rateLimited(new Date(new Date(oldest ?? Date.now()).getTime() + ROLLING_DAY_MS));
    }
  }

  const chain = getChain(BASE_CHAIN_ID);
  const transport = chainTransport(BASE_CHAIN_ID);
  const publicClient = createPublicClient({ chain: chain.viemChain, transport });
  const walletClient = createWalletClient({ account, chain: chain.viemChain, transport });

  const rewardRecipients = buildEarnKitRewardRecipients({ safe, creator });
  const config = buildClankerConfig({
    name: body.name.trim(),
    symbol: body.symbol.trim().toUpperCase(),
    image: body.imageUrl || body.tokenURI,
    creator,
    recipients: rewardRecipients,
    description: body.description,
  });
  return { existingUser, chain, publicClient, walletClient, rewardRecipients, config };
}

export async function POST(request: NextRequest) {
  if (deployCaller(request.headers.get("authorization")) !== "earnkit") {
    return fail(401, "Unauthorized", { message: "Invalid or missing API key." });
  }
  const gasKey = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex | undefined;
  if (!gasKey) {
    return NextResponse.json({ error: "Server configuration error", message: "Gas wallet not configured." }, { status: 503 });
  }
  let account: ReturnType<typeof privateKeyToAccount>;
  try {
    account = privateKeyToAccount(gasKey);
  } catch {
    return NextResponse.json({ error: "Server configuration error", message: "Gas wallet key is invalid." }, { status: 503 });
  }
  // Checked before any read or mint, so a misconfiguration never spends a launch slot.
  const safe = process.env.EARNKIT_SAFE as Address | undefined;
  if (!safe || !isAddress(safe) || safe.toLowerCase() === zeroAddress) {
    return NextResponse.json({ error: "EarnKit fee split isn't configured" }, { status: 503 });
  }

  let body: DeployRequest;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Body must be JSON");
  }

  if (typeof body.name !== "string" || !body.name.trim()) return fail(400, "Token name is required");
  if (typeof body.symbol !== "string" || !body.symbol.trim()) return fail(400, "Token symbol is required");
  if (body.name.length > 50) return fail(400, "Token name must be 50 characters or less");
  if (body.symbol.length > 10) return fail(400, "Token symbol must be 10 characters or less");
  if (typeof body.creatorWallet !== "string" || !isAddress(body.creatorWallet, { strict: false })) {
    return fail(400, "Valid creator wallet address required");
  }
  // The creator administers its own slot, so it can never be the Safe.
  if (body.creatorWallet.toLowerCase() === safe.toLowerCase()) {
    return fail(400, "creatorWallet can't be EarnKit's Safe");
  }
  if (typeof body.tokenURI !== "string" || !/^(ipfs|https):\/\//.test(body.tokenURI)) {
    return fail(400, "Token URI must be an ipfs:// or https:// URI");
  }
  if (body.chainId !== undefined && body.chainId !== null && body.chainId !== BASE_CHAIN_ID) {
    return fail(400, "Unsupported chainId", { message: "tokens.fun launches on Base (8453) only." });
  }
  // strict:false accepts a bad EIP-55 checksum, which later fails ABI encoding; checksum it here.
  const creator = getAddress(body.creatorWallet.toLowerCase());

  try {
    const wallet = creator.toLowerCase();
    // Everything before the deploy is sent: any throw here minted nothing, so it is a retryable 503.
    let prepared: Prepared | NextResponse;
    try {
      prepared = await prepareLaunch({ account, safe, creator, wallet, body });
    } catch (err) {
      console.error("[deploy] failed before the deploy was sent:", err);
      return preMint("The launch couldn't be prepared.");
    }
    if (prepared instanceof NextResponse) return prepared;
    const { existingUser, chain, publicClient, walletClient, rewardRecipients, config } = prepared;

    // One launch at a time from this server, then wait up to 30s for the gas wallet's pending txs, then refuse.
    const pending = async () => {
      const [confirmed, withPending] = await Promise.all([
        publicClient.getTransactionCount({ address: account.address }),
        publicClient.getTransactionCount({ address: account.address, blockTag: "pending" }),
      ]);
      return withPending - confirmed;
    };
    type Launch = { refused: NextResponse } | { minted: Awaited<ReturnType<typeof deployClankerToken>> };
    const launched = await oneLaunchAtATime(async (): Promise<Launch> => {
      try {
        for (let waited = 0; (await pending()) > 0; waited += 3000) {
          if (waited >= 30000) {
            return { refused: fail(503, "Pending transactions detected. Try again in a few minutes.") };
          }
          await new Promise((r) => setTimeout(r, 3000));
        }
      } catch (err) {
        // The pending check failed before any send: nothing minted, safe to retry.
        console.error("[deploy] pending-tx check failed:", err);
        return { refused: preMint("Base RPC unavailable") };
      }
      // One attempt only: a deploy mints a new token every time it runs.
      try {
        return { minted: await deployClankerToken(config, { walletClient, publicClient }) };
      } catch (err) {
        const sentHash = broadcastTxHash(err);
        if (sentHash) {
          // Broadcast, then failed (receipt timeout, RPC error, no address): it may still mint.
          console.error("[deploy] failed after broadcast:", sentHash, err);
          return {
            refused: statusUnknown(
              "The deploy transaction was sent but its outcome couldn't be confirmed. It may still have succeeded. Check the txHash on-chain before retrying.",
              sentHash,
            ),
          };
        }
        if (isTimeoutError(err)) {
          // A timed-out send may have reached the node; a retry could mint a second coin.
          console.error("[deploy] timed out before a hash came back:", err);
          return {
            refused: statusUnknown(
              "The deploy timed out before a transaction hash came back. It may still have been sent. Check the gas wallet on-chain before retrying.",
            ),
          };
        }
        if (String(err).includes("reverted")) {
          console.error("[deploy] reverted:", String(err));
          return { refused: fail(500, "Deployment failed", { message: "Contract execution reverted." }) };
        }
        throw err;
      }
    });
    if ("refused" in launched) return launched.refused;
    const { tokenAddress, txHash } = launched.minted;

    const weth = defaultNumeraire(BASE_CHAIN_ID).address;
    const poolId =
      (await readClankerPoolId(tokenAddress, BASE_CHAIN_ID, { retries: 6, retryDelayMs: 1500 })) ??
      resolveTokenPoolId({ tokenAddress, poolHook: chain.poolHook, protocol: "clanker", feeType: chain.feeType }, weth);

    // The name and symbol as minted, not as asked.
    const erc20 = [
      { name: "name", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
      { name: "symbol", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
    ] as const;
    let name = config.name;
    let symbol = config.symbol;
    try {
      [name, symbol] = await Promise.all([
        publicClient.readContract({ address: tokenAddress, abi: erc20, functionName: "name" }),
        publicClient.readContract({ address: tokenAddress, abi: erc20, functionName: "symbol" }),
      ]);
    } catch {
      console.warn("[deploy] couldn't read name/symbol on-chain; using the request's");
    }

    let dbPersisted = true;
    try {
      let userId = existingUser?.id;
      if (!userId) {
        userId = `api_earnkit_${nanoid(8)}`;
        await db.insert(users).values({ id: userId, walletAddress: wallet, lastLoginAt: new Date() }).returning();
      }
      await db.insert(deployedTokens).values({
        id: nanoid(),
        userId,
        tokenAddress,
        name,
        symbol,
        decimals: 18,
        totalSupply: "100000000000000000000000000000",
        txHash,
        deployerAddress: creator,
        tokenAdmin: creator,
        originalAdmin: creator,
        imageUrl: body.imageUrl || null,
        description: body.description || null,
        // http(s) only: these render as links wherever the token's socials are shown.
        socialMediaUrls: sanitizeSocialUrls([
          ...(body.website ? [{ platform: "website", url: body.website }] : []),
          ...(body.twitter ? [{ platform: "twitter", url: body.twitter }] : []),
        ]),
        protocol: "clanker",
        chainId: BASE_CHAIN_ID,
        poolId,
        poolHook: chain.poolHook,
        locker: chain.clankerLocker,
        pairedToken: weth,
        feeType: chain.feeType,
        feeConfig: FEE_CONFIGS.Dynamic3,
        rewardRecipients: rewardRecipients.map((r) => ({ recipient: r.recipient, admin: r.admin, bps: r.bps })),
        contextInterface: "tokens.fun",
        contextPlatform: "earnkit",
        source: "earnkit",
        isVerified: false,
        isActive: true,
        creatorTwitterHandle: handleFromTwitterUrl(body.twitter),
        tokenSource: "external",
        appUrl: body.appUrl || null,
        buybackPercent: 0,
        deployedAt: new Date(),
      });
    } catch (dbError) {
      // Minted on-chain with no row: the fee indexer won't attribute its fees. Loud, for manual reconciliation.
      console.error("[deploy] MINTED BUT NOT SAVED", { tokenAddress, txHash, dbError });
      dbPersisted = false;
    }

    return NextResponse.json({
      success: true,
      dbPersisted,
      ...(dbPersisted ? {} : { warning: "Token minted on-chain but not recorded in our DB; queued for reconciliation." }),
      tokenAddress,
      txHash,
      poolId,
      chainId: BASE_CHAIN_ID,
      chain: chain.key,
      urls: {
        tokensfun: `https://tokens.fun/coin/${tokenAddress}`,
        explorer: chain.explorerTokenUrl(tokenAddress),
      },
      feeSplit: {
        safe: EARNKIT_REWARD_BPS.safe / 100,
        creator: EARNKIT_REWARD_BPS.creator / 100,
        clankerProtocol: 20,
        note: "Percentages of the 80% left after Clanker's 20%. All fees are paid in WETH.",
      },
    });
  } catch (error) {
    console.error("[deploy] error:", error);
    return NextResponse.json(
      { error: "Internal server error", message: "An unexpected error occurred. Please try again." },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "operational" });
}
