/**
 * Collect LP fees for ANY Doppler token by address — no DB lookup required.
 *
 * Works for tokens missing from `deployed_tokens`. Auto-detects the hook type:
 *   1. Standard Doppler hook: reads getState(asset) → poolKey → derives poolId,
 *      then collectFees(poolId) on the dopplerHookInitializer.
 *   2. Rehype fallback: collectFees(asset) on the rehypeDopplerHookInitializer.
 *
 * Collection is permissionless and distributes to the immutable beneficiaries
 * (creator / MINI buyback / Doppler protocol). Whoever signs only pays gas.
 *
 * Usage:
 *   npx tsx scripts/collect-fees-any.ts <tokenAddress> [--execute]
 *
 * Env (either works as the gas payer):
 *   COLLECTOR_PRIVATE_KEY  or  TOKENS_GAS_WALLET_PRIVATE_KEY
 */

import { config } from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  formatEther,
  getAddress,
  http,
  isAddress,
  keccak256,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import {
  dopplerHookInitializerAbi,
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

type PoolKey = {
  currency0: `0x${string}`;
  currency1: `0x${string}`;
  fee: number;
  tickSpacing: number;
  hooks: `0x${string}`;
};

function computePoolId(k: PoolKey): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" },
        { type: "address" },
        { type: "uint24" },
        { type: "int24" },
        { type: "address" },
      ],
      [k.currency0, k.currency1, k.fee, k.tickSpacing, k.hooks]
    )
  );
}

async function main() {
  const tokenArg = process.argv.find((a) => isAddress(a));
  const execute = process.argv.includes("--execute");
  if (!tokenArg) {
    throw new Error("Usage: npx tsx scripts/collect-fees-any.ts <tokenAddress> [--execute]");
  }

  const rawKey =
    process.env.COLLECTOR_PRIVATE_KEY || process.env.TOKENS_GAS_WALLET_PRIVATE_KEY;
  if (!rawKey) {
    throw new Error("Set COLLECTOR_PRIVATE_KEY or TOKENS_GAS_WALLET_PRIVATE_KEY (funds gas only)");
  }
  // Normalize: strip whitespace/quotes and ensure a 0x-prefixed 32-byte hex key.
  const cleaned = rawKey.trim().replace(/^['"]|['"]$/g, "").replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(cleaned)) {
    throw new Error(
      `Private key must be 64 hex chars (32 bytes), got ${cleaned.length} chars. ` +
        `Paste the raw key with or without 0x — no quotes or spaces.`
    );
  }
  const privateKey = `0x${cleaned}` as Hex;

  const asset = getAddress(tokenArg);
  const account = privateKeyToAccount(privateKey);
  const addresses = getAddresses(8453);
  const stdInit = getAddress(addresses.dopplerHookInitializer!);
  const rehypeInit = getAddress(addresses.rehypeDopplerHookInitializer!);

  const publicClient = createPublicClient({ chain: base, transport: http(getRpcUrl(), { timeout: 60_000 }) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(getRpcUrl(), { timeout: 60_000 }) });

  console.log(`Token:     ${asset}`);
  console.log(`Collector: ${account.address}`);
  console.log(`Mode:      ${execute ? "EXECUTE" : "dry-run"}`);

  // --- Path 1: standard Doppler hook (derive poolId from on-chain getState) ---
  try {
    const state = (await publicClient.readContract({
      address: stdInit,
      abi: dopplerHookInitializerAbi,
      functionName: "getState",
      args: [asset],
    })) as readonly unknown[];
    const rawKey = state[5] as PoolKey;
    const poolKey: PoolKey = {
      currency0: getAddress(rawKey.currency0),
      currency1: getAddress(rawKey.currency1),
      fee: Number(rawKey.fee),
      tickSpacing: Number(rawKey.tickSpacing),
      hooks: getAddress(rawKey.hooks),
    };
    const poolId = computePoolId(poolKey);
    console.log(`\nStandard Doppler hook detected.`);
    console.log(`  initializer: ${stdInit}`);
    console.log(`  poolId:      ${poolId}`);

    const sim = await publicClient.simulateContract({
      address: stdInit,
      abi: dopplerHookInitializerAbi,
      functionName: "collectFees",
      args: [poolId],
      account,
    });
    const [fees0, fees1] = sim.result as readonly [bigint, bigint];
    console.log(`  collectable fees0 (${poolKey.currency0}): ${formatEther(fees0)}`);
    console.log(`  collectable fees1 (${poolKey.currency1}): ${formatEther(fees1)}`);

    if (fees0 === BigInt(0) && fees1 === BigInt(0)) {
      console.log("\nNothing collectable right now — no LP fees have accrued since the last collect.");
      return;
    }
    if (!execute) {
      console.log("\nDry-run only. Add --execute to broadcast. Fees split to the fixed beneficiaries (creator / MINI / Doppler).");
      return;
    }
    const hash = await walletClient.writeContract(sim.request);
    console.log(`\nSubmitted: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
    console.log(`Confirmed in block ${receipt.blockNumber}`);
    return;
  } catch (err) {
    const msg = err instanceof Error ? err.message.split("\n")[0] : String(err);
    console.log(`\nStandard hook path did not apply (${msg.slice(0, 120)}). Trying rehype…`);
  }

  // --- Path 2: rehype fallback (collectFees by asset address) ---
  const sim = await publicClient.simulateContract({
    address: rehypeInit,
    abi: rehypeDopplerHookAbi,
    functionName: "collectFees",
    args: [asset],
    account,
  });
  console.log(`\nRehype hook path. initializer: ${rehypeInit}`);
  console.log(`  balanceDelta: ${(sim.result as bigint).toString()}`);
  if ((sim.result as bigint) === BigInt(0)) {
    console.log("\nNothing collectable right now via rehype either.");
    return;
  }
  if (!execute) {
    console.log("\nDry-run only. Add --execute to broadcast.");
    return;
  }
  const hash = await walletClient.writeContract(sim.request);
  console.log(`\nSubmitted: ${hash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
  console.log(`Confirmed in block ${receipt.blockNumber}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
