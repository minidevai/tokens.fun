import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, isNotNull } from "drizzle-orm";
// Hook address is per-token (stored in pool_hook column)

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

// dopplerHookInitializer.collectFees(poolId) — distributes to all beneficiaries
const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [{ name: "fees0", type: "uint128" }, { name: "fees1", type: "uint128" }],
  },
] as const;

const BATCH_SIZE = 50;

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

    let collected = 0;
    let failed = 0;
    const errors: string[] = [];

    // Process in batches
    for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
      const batch = tokens.slice(i, i + BATCH_SIZE);

      for (const token of batch) {
        if (!token.poolId || !token.poolHook) continue;

        try {
          // Call collectFees(poolId) on dopplerHookInitializer — distributes to caller's shares
          const txHash = await walletClient.writeContract({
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
          // Skip tokens with no accrued fees (reverts are expected for zero-fee pools)
          if (msg.includes("revert") || msg.includes("no fees")) {
            console.log(`[collect-fees] Skipped ${token.tokenAddress} (no fees or reverted)`);
          } else {
            console.error(`[collect-fees] Failed for ${token.tokenAddress}:`, msg);
            errors.push(`${token.tokenAddress}: ${msg.slice(0, 100)}`);
          }
        }
      }
    }

    return NextResponse.json({
      message: `Fee collection complete`,
      total: tokens.length,
      collected,
      failed,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    console.error("[collect-fees] Cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
