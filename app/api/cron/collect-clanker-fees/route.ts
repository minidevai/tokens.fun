import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, createWalletClient, http, type Hex, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import {
  availableClankerRewards,
  claimClankerRewards,
  collectClankerRewards,
} from "@/lib/launch/clankerFees";

// Claims are time-bounded internally; allow up to 60s wall-clock.
export const maxDuration = 60;

/**
 * Cron: claim accrued LP fees for all active Clanker tokens.
 *
 * Clanker's fee-conversion locker auto-collects LP fees on every swap and credits
 * each reward recipient in WETH (every recipient is token:"Paired"). This cron
 * just withdraws (permissionless `claimRewards(token, recipient)`) for each
 * recipient above a dust threshold — the platform / creator / MINI-buyback slots.
 *
 * The MINI-buyback recipient is the platform BUYBACK_WALLET; the WETH claimed to
 * it is later swapped→MINI→burned by the existing buyback worker. No token→WETH
 * sweep is needed here (fees already arrive as WETH).
 *
 * Doppler tokens are handled by the separate /api/cron/collect-fees route.
 * Schedule: every 4 hours.
 */

const CRON_SECRET = process.env.CRON_SECRET;
const GAS_WALLET_KEY = process.env.BUYBACK_WALLET_PRIVATE_KEY as Hex;
const MINI_ADDRESS_LC = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
// Skip claims below this WETH amount (wei) so we don't spend more gas than we collect.
const MIN_CLAIM_WEI = BigInt(process.env.CLANKER_MIN_CLAIM_WEI || "1000000000000000"); // 0.001 WETH

export async function GET(request: NextRequest) {
  if (!CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!GAS_WALLET_KEY) {
    return NextResponse.json({ error: "Gas wallet not configured" }, { status: 503 });
  }

  try {
    const tokens = await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        rewardRecipients: deployedTokens.rewardRecipients,
      })
      .from(deployedTokens)
      .where(and(eq(deployedTokens.isActive, true), eq(deployedTokens.protocol, "clanker")));

    if (tokens.length === 0) {
      return NextResponse.json({ message: "No active Clanker tokens", claimed: 0 });
    }

    const rpcUrl =
      process.env.BASE_RPC_URL ||
      (process.env.ALCHEMY_API_KEY
        ? `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`
        : "https://base.publicnode.com");
    const account = privateKeyToAccount(GAS_WALLET_KEY);
    const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl, { timeout: 30_000 }) });
    const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl, { timeout: 30_000 }) });
    const clients = { walletClient, publicClient };

    const startTime = Date.now();
    const TIME_BUDGET_MS = Number(process.env.COLLECT_TIME_BUDGET_MS) || 45_000;
    const MAX_CLAIMS_PER_RUN = Number(process.env.CLANKER_MAX_CLAIMS_PER_RUN) || 40;

    let harvested = 0;
    let claimed = 0;
    let skippedDust = 0;
    let failed = 0;
    let deferred = 0;
    const errors: string[] = [];

    // Per token: harvest pool fees → fee locker, then claim each recipient's WETH.
    outer: for (let ti = 0; ti < tokens.length; ti++) {
      const t = tokens[ti];
      if (t.tokenAddress.toLowerCase() === MINI_ADDRESS_LC) continue;
      if (Date.now() - startTime > TIME_BUDGET_MS || claimed >= MAX_CLAIMS_PER_RUN) {
        deferred = tokens.length - ti;
        break;
      }
      const token = t.tokenAddress as Address;

      // Harvest (permissionless). The fee-conversion locker also auto-collects on
      // swaps, so a failure here is non-fatal — we still try the claims below.
      try {
        const collectTx = await collectClankerRewards(clients, token);
        await publicClient.waitForTransactionReceipt({ hash: collectTx, timeout: 30_000 });
        harvested++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`collect ${token}: ${msg.slice(0, 80)}`);
      }

      const recipients = (t.rewardRecipients ?? []) as { recipient: string }[];
      const seen = new Set<string>();
      let claimedWeiThisToken = BigInt(0);
      for (const r of recipients) {
        const rl = r.recipient?.toLowerCase();
        if (!rl || seen.has(rl)) continue;
        seen.add(rl);
        if (Date.now() - startTime > TIME_BUDGET_MS || claimed >= MAX_CLAIMS_PER_RUN) {
          deferred = tokens.length - ti;
          break outer;
        }
        const recipient = r.recipient as Address;
        try {
          const available = await availableClankerRewards(clients, token, recipient);
          if (available < MIN_CLAIM_WEI) {
            skippedDust++;
            continue;
          }
          const txHash = await claimClankerRewards(clients, token, recipient);
          await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
          claimed++;
          claimedWeiThisToken += available;
          console.log(`[collect-clanker-fees] Claimed ${available} wei WETH for ${recipient} on ${token}`);
        } catch (err) {
          failed++;
          const msg = err instanceof Error ? err.message : String(err);
          // "NoFeesToClaim" and similar are expected races — record briefly.
          errors.push(`${token}/${recipient}: ${msg.slice(0, 100)}`);
        }
      }

      // Accumulate realized WETH revenue (cumulative claimed) for the dashboard.
      // The reader adds current-claimable on top; upsert semantics need the total.
      if (claimedWeiThisToken > BigInt(0)) {
        try {
          await db
            .update(deployedTokens)
            .set({
              lifetimeFeesWeth: sql`(COALESCE(${deployedTokens.lifetimeFeesWeth}, '0')::numeric + ${claimedWeiThisToken.toString()})::text`,
            })
            .where(eq(deployedTokens.tokenAddress, t.tokenAddress));
        } catch (err) {
          errors.push(`accumulate ${token}: ${(err instanceof Error ? err.message : String(err)).slice(0, 60)}`);
        }
      }
    }

    return NextResponse.json({
      message: "Clanker fee claim complete",
      tokens: tokens.length,
      harvested,
      claimed,
      skippedDust,
      failed,
      deferred,
      errors: errors.length > 0 ? errors.slice(0, 20) : undefined,
    });
  } catch (error) {
    console.error("[collect-clanker-fees] Cron error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
