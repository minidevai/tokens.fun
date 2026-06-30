import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import { getAddresses, rehypeDopplerHookAbi } from "@whetstone-research/doppler-sdk/evm";
import { sweepFeesToSplits } from "@/lib/services/feeSweepService";
// Hook address is per-token (stored in pool_hook column)

// Collection + sweep are time-bounded internally; allow up to 60s wall-clock.
export const maxDuration = 60;

/**
 * Cron: Collect fees for all active Doppler tokens
 *
 * Calls StreamableFeesLockerV2.collectFees(poolId) for each active token.
 * This is permissionless — anyone can call it to trigger fee distribution.
 * Each beneficiary receives their proportional share of TOKEN + WETH.
 *
 * Schedule: every 4 hours (0 * /4 * * *)
 * Gas: ~100-150K per call on Base (~$0.01-0.03)
 */

const CRON_SECRET = process.env.CRON_SECRET;
const GAS_WALLET_KEY = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY as Hex;

// Generic locker path: collectFees(poolId) on the per-token hook.
const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [{ name: "fees0", type: "uint128" }, { name: "fees1", type: "uint128" }],
  },
] as const;

// Rehype tokens use a dedicated initializer: getHookFees(poolId) to read
// collectable beneficiary fees, collectFees(tokenAddress) to distribute them.
// (Mirrors scripts/collect-token-fees.ts — the generic poolId path reverts here.)
const REHYPE_INITIALIZER = getAddresses(8453).rehypeDopplerHookInitializer as
  | `0x${string}`
  | undefined;

export async function GET(request: NextRequest) {
  // Auth check — require CRON_SECRET always
  if (!CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!GAS_WALLET_KEY) {
    return NextResponse.json({ error: "Gas wallet not configured" }, { status: 503 });
  }

  try {
    // Fetch all active tokens with poolIds and hook addresses
    const tokens = await db
      .select({
        poolId: deployedTokens.poolId,
        tokenAddress: deployedTokens.tokenAddress,
        poolHook: deployedTokens.poolHook,
        feeType: deployedTokens.feeType,
      })
      .from(deployedTokens)
      .where(
        and(
          eq(deployedTokens.isActive, true),
          isNotNull(deployedTokens.poolId),
          isNotNull(deployedTokens.poolHook)
        )
      );

    if (tokens.length === 0) {
      return NextResponse.json({ message: "No active tokens to collect fees for", collected: 0 });
    }

    // Setup clients
    const rpcUrl = process.env.BASE_RPC_URL || "https://base.publicnode.com";
    const account = privateKeyToAccount(GAS_WALLET_KEY);

    const publicClient = createPublicClient({
      chain: base,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });

    const walletClient = createWalletClient({
      account,
      chain: base,
      transport: http(rpcUrl, { timeout: 30_000 }),
    });

    const startTime = Date.now();
    const TIME_BUDGET_MS = Number(process.env.COLLECT_TIME_BUDGET_MS) || 25_000;
    const MAX_COLLECTS_PER_RUN = Number(process.env.COLLECT_MAX_PER_RUN) || 40;
    const READ_CHUNK = 25;

    const isRehype = (t: (typeof tokens)[number]) => t.feeType === "rehype" && !!REHYPE_INITIALIZER;

    // Phase 1 — gasless pre-filter (eth_call, no gas, parallel-safe): keep only
    // tokens that actually have collectable fees. Rehype tokens are read via
    // getHookFees(poolId); others via a collectFees(poolId) simulation. Reverts
    // (zero-fee pools) are expected and simply filtered out.
    const collectable: typeof tokens = [];
    for (let i = 0; i < tokens.length; i += READ_CHUNK) {
      const chunk = tokens.slice(i, i + READ_CHUNK);
      const checks = await Promise.all(
        chunk.map(async (token) => {
          if (!token.poolId || !token.poolHook) return false;
          try {
            if (isRehype(token)) {
              const fees = (await publicClient.readContract({
                address: REHYPE_INITIALIZER!,
                abi: rehypeDopplerHookAbi,
                functionName: "getHookFees",
                args: [token.poolId as Hex],
              })) as readonly bigint[];
              // [fees0, fees1, beneficiaryFees0, beneficiaryFees1, airlockOwnerFees0, airlockOwnerFees1]
              return (fees[2] ?? BigInt(0)) > BigInt(0) || (fees[3] ?? BigInt(0)) > BigInt(0);
            }
            const { result } = await publicClient.simulateContract({
              address: token.poolHook as `0x${string}`,
              abi: COLLECT_FEES_ABI,
              functionName: "collectFees",
              args: [token.poolId as Hex],
              account,
            });
            const [fees0, fees1] = result as readonly [bigint, bigint];
            return fees0 > BigInt(0) || fees1 > BigInt(0);
          } catch {
            return false;
          }
        })
      );
      chunk.forEach((token, idx) => {
        if (checks[idx]) collectable.push(token);
      });
    }

    let collected = 0;
    let failed = 0;
    let deferred = 0;
    const errors: string[] = [];

    // Phase 2 — collect only the tokens with fees, bounded by a time budget and
    // a per-run cap so the function can never exceed the serverless limit. Any
    // leftovers still have fees and are picked up by the next run.
    for (let idx = 0; idx < collectable.length; idx++) {
      const token = collectable[idx];
      if (Date.now() - startTime > TIME_BUDGET_MS || collected >= MAX_COLLECTS_PER_RUN) {
        deferred = collectable.length - idx;
        break;
      }
      try {
        const txHash = isRehype(token)
          ? await walletClient.writeContract({
              address: REHYPE_INITIALIZER!,
              abi: rehypeDopplerHookAbi,
              functionName: "collectFees",
              args: [token.tokenAddress as `0x${string}`],
              account,
              chain: base,
            })
          : await walletClient.writeContract({
              address: token.poolHook as `0x${string}`,
              abi: COLLECT_FEES_ABI,
              functionName: "collectFees",
              args: [token.poolId as Hex],
              account,
              chain: base,
            });
        await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        collected++;
        console.log(`[collect-fees] Collected for ${token.tokenAddress} (pool: ${token.poolId})`);
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[collect-fees] Failed for ${token.tokenAddress}:`, msg);
        errors.push(`${token.tokenAddress}: ${msg.slice(0, 100)}`);
      }
    }

    // Right after collection: swap the buyback wallet's freshly-received tokens
    // to WETH and forward all WETH to the Splits buyback. Restricted to the
    // tokens we just touched; time-bounded so it can't blow the function budget.
    let sweep: unknown;
    try {
      sweep = await sweepFeesToSplits({
        candidates: collectable.map((t) => t.tokenAddress),
        timeBudgetMs: 20_000,
      });
    } catch (err) {
      sweep = { success: false, error: err instanceof Error ? err.message : String(err) };
    }

    return NextResponse.json({
      message: `Fee collection complete`,
      total: tokens.length,
      withFees: collectable.length,
      collected,
      failed,
      deferred,
      errors: errors.length > 0 ? errors : undefined,
      sweep,
    });
  } catch (error) {
    console.error("[collect-fees] Cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
