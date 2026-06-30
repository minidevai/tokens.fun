/**
 * Collect fees for a rehype token directly from its address — no DB lookup.
 *
 * Use when a token isn't in deployed_tokens (e.g. its deploy-time DB insert
 * failed) but its rehype pool exists on-chain. Rehype collection only needs the
 * token address: rehypeDopplerHookInitializer.collectFees(tokenAddress).
 *
 * Usage: npx tsx scripts/collect-token-fees-direct.ts <tokenAddress> [--execute]
 */

import { config } from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  getAddress,
  http,
  isAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  decodeBalanceDelta,
  getAddresses,
  rehypeDopplerHookAbi,
} from "@whetstone-research/doppler-sdk/evm";

config({ path: ".env.local" });
config({ path: ".env" });

function getRpcUrl() {
  if (process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) {
    return `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  }
  return "https://base.publicnode.com";
}

async function main() {
  const tokenArg = process.argv.find((arg) => isAddress(arg));
  const execute = process.argv.includes("--execute");
  if (!tokenArg) {
    throw new Error("Usage: npx tsx scripts/collect-token-fees-direct.ts <tokenAddress> [--execute]");
  }

  const privateKey = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY || process.env.COLLECTOR_PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("TOKENS_GAS_WALLET_PRIVATE_KEY or COLLECTOR_PRIVATE_KEY is not set");
  }

  const tokenAddress = getAddress(tokenArg);
  const account = privateKeyToAccount(privateKey as Hex);
  const rehype = getAddress(getAddresses(base.id).rehypeDopplerHookInitializer!);

  const publicClient = createPublicClient({ chain: base, transport: http(getRpcUrl(), { timeout: 60_000 }) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(getRpcUrl(), { timeout: 60_000 }) });

  console.log(`Token:      ${tokenAddress}`);
  console.log(`Rehype init: ${rehype}`);
  console.log(`Collector:  ${account.address}`);
  console.log(`Mode:       ${execute ? "EXECUTE" : "dry-run"}`);

  // Simulate (gasless) — reverts if nothing is collectable.
  let request;
  try {
    const sim = await publicClient.simulateContract({
      address: rehype,
      abi: rehypeDopplerHookAbi,
      functionName: "collectFees",
      args: [tokenAddress],
      account,
    });
    request = sim.request;
    const decoded = decodeBalanceDelta(sim.result as bigint);
    console.log("\nSimulation passed:");
    console.log(`  amount0: ${formatEther(decoded.amount0)}`);
    console.log(`  amount1: ${formatEther(decoded.amount1)}`);

    if (decoded.amount0 === BigInt(0) && decoded.amount1 === BigInt(0)) {
      console.log("\nNo fees accrued for this pool right now — nothing to collect.");
      return;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`\nNothing collectable / not a rehype pool: ${msg.slice(0, 200)}`);
    process.exit(1);
  }

  if (!execute) {
    console.log("\nDry-run only. Add --execute to broadcast.");
    return;
  }

  const hash = await walletClient.writeContract(request);
  console.log(`\nSubmitted: ${hash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
  console.log(`Confirmed in block ${receipt.blockNumber}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
