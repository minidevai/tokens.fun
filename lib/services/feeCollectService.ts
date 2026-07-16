/**
 * Fee collection — calls collectFees(poolId) on each active token's pool hook so
 * the buyback wallet's LP-fee share (TOKEN + WETH) is distributed to it.
 *
 * Runs directly against Base with viem (which, unlike ethers v5, estimates gas
 * reliably for this call). Counterpart to feeSweepService, which turns what this
 * collects into WETH.
 *
 * Env: DATABASE_URL, BASE_RPC_URL | ALCHEMY_API_KEY, BUYBACK_WALLET_PRIVATE_KEY
 */

import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { and, eq, isNotNull } from "drizzle-orm";

const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [{ name: "fees0", type: "uint128" }, { name: "fees1", type: "uint128" }],
  },
] as const;

// MINI lives on a different hook (collectFees reverts) and is never sold; skip.
const MINI_ADDRESS_LC = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";

export interface CollectResult {
  collected: number;
  tokens: Array<{
    token: string;
    symbol: string | null;
    status: "collected" | "nothing_to_collect" | "skipped";
    fees0?: string;
    fees1?: string;
    txHash?: string;
    error?: string;
  }>;
}

function rpcUrl(): string {
  if (process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) return `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  return "https://mainnet.base.org";
}

/**
 * Collect every active token's accrued LP fees into the buyback wallet.
 *
 * Signed by the buyback wallet (0x6DCe) — the beneficiary, and the same wallet
 * the admin page claims with. Each token is simulated first, so tokens with no
 * accrued fees cost nothing but a gasless read. A token that reverts is logged
 * and skipped rather than failing the run — its fees stay put for the next pass.
 */
export async function collectAllFees(): Promise<CollectResult> {
  const { db } = await import("@/db");
  const { deployedTokens } = await import("@/db/schema");

  const key = process.env.BUYBACK_WALLET_PRIVATE_KEY;
  if (!key) throw new Error("BUYBACK_WALLET_PRIVATE_KEY not set");
  const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);

  const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl(), { timeout: 30_000 }) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl(), { timeout: 30_000 }) });

  const tokens = (
    await db
      .select({
        tokenAddress: deployedTokens.tokenAddress,
        symbol: deployedTokens.symbol,
        poolId: deployedTokens.poolId,
        poolHook: deployedTokens.poolHook,
      })
      .from(deployedTokens)
      .where(and(eq(deployedTokens.isActive, true), isNotNull(deployedTokens.poolId), isNotNull(deployedTokens.poolHook)))
  ).filter((t) => t.tokenAddress.toLowerCase() !== MINI_ADDRESS_LC);

  console.log(`[collect] signer ${account.address} — ${tokens.length} active tokens`);
  const results: CollectResult["tokens"] = [];
  let collected = 0;

  for (const t of tokens) {
    if (!t.poolId || !t.poolHook) continue;
    try {
      // Pre-check: simulate collectFees(poolId) on the pool hook. Skip if 0/0.
      const { result, request } = await publicClient.simulateContract({
        address: t.poolHook as `0x${string}`,
        abi: COLLECT_FEES_ABI,
        functionName: "collectFees",
        args: [t.poolId as Hex],
        account,
      });
      const [fees0, fees1] = result as readonly [bigint, bigint];
      if (fees0 === BigInt(0) && fees1 === BigInt(0)) {
        console.log(`  ${t.symbol}: nothing to collect`);
        results.push({ token: t.tokenAddress, symbol: t.symbol, status: "nothing_to_collect" });
        continue;
      }
      const hash = await walletClient.writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
      collected++;
      console.log(`  ${t.symbol}: collected (fees0=${fees0} fees1=${fees1}) ${hash}`);
      results.push({
        token: t.tokenAddress,
        symbol: t.symbol,
        status: "collected",
        fees0: fees0.toString(),
        fees1: fees1.toString(),
        txHash: hash,
      });
    } catch (e) {
      const msg = (e as Error).message.split("\n")[0].slice(0, 90);
      console.log(`  ${t.symbol}: skip — ${msg}`);
      results.push({ token: t.tokenAddress, symbol: t.symbol, status: "skipped", error: msg });
    }
  }

  console.log(`[collect] done — ${collected} token(s) collected`);
  return { collected, tokens: results };
}
