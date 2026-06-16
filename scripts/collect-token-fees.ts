import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  getAddress,
  http,
  isAddress,
  type Address,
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

const COLLECT_FEES_ABI = [
  {
    name: "collectFees",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [
      { name: "fees0", type: "uint128" },
      { name: "fees1", type: "uint128" },
    ],
  },
] as const;

type TokenRow = {
  token_address: string;
  name: string;
  symbol: string;
  pool_id: string | null;
  pool_hook: string | null;
  locker: string | null;
  fee_type: string | null;
  paired_token: string | null;
};

function getRpcUrl() {
  if (process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) {
    return `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  }
  return "https://base.publicnode.com";
}

function uniqueAddresses(values: Array<string | null | undefined>) {
  return Array.from(
    new Map(
      values
        .filter((value): value is string => Boolean(value && isAddress(value)))
        .map((value) => [value.toLowerCase(), getAddress(value)])
    ).values()
  );
}

function mapPoolFees({
  tokenAddress,
  pairedToken,
  fees0,
  fees1,
}: {
  tokenAddress: string;
  pairedToken: string;
  fees0: bigint;
  fees1: bigint;
}) {
  const tokenIsCurrency0 = tokenAddress.toLowerCase() < pairedToken.toLowerCase();
  return {
    tokenFees: tokenIsCurrency0 ? fees0 : fees1,
    pairedFees: tokenIsCurrency0 ? fees1 : fees0,
    tokenIsCurrency0,
  };
}

async function main() {
  const tokenArg = process.argv.find((arg) => isAddress(arg));
  const execute = process.argv.includes("--execute");

  if (!tokenArg) {
    throw new Error("Usage: npx tsx scripts/collect-token-fees.ts <tokenAddress> [--execute]");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");

  const privateKey = process.env.TOKENS_GAS_WALLET_PRIVATE_KEY || process.env.COLLECTOR_PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("TOKENS_GAS_WALLET_PRIVATE_KEY or COLLECTOR_PRIVATE_KEY is not set");
  }

  const tokenAddress = getAddress(tokenArg);
  const sql = neon(databaseUrl);
  const rows = await sql`
    select token_address, name, symbol, pool_id, pool_hook, locker, fee_type, paired_token
      from deployed_tokens
     where lower(token_address) = lower(${tokenAddress})
     limit 1
  ` as TokenRow[];

  if (rows.length === 0) {
    throw new Error(`Token ${tokenAddress} was not found in deployed_tokens`);
  }

  const token = rows[0];
  if (!token.pool_id) throw new Error(`Token ${tokenAddress} has no pool_id`);

  const account = privateKeyToAccount(privateKey as Hex);
  const publicClient = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 60_000 }),
  });
  const walletClient = createWalletClient({
    account,
    chain: base,
    transport: http(getRpcUrl(), { timeout: 60_000 }),
  });
  const addresses = getAddresses(8453);
  const pairedToken = token.paired_token || addresses.weth;

  console.log(`Token: ${token.name} (${token.symbol})`);
  console.log(`Address: ${tokenAddress}`);
  console.log(`Pool ID: ${token.pool_id}`);
  console.log(`Fee type: ${token.fee_type || "unknown"}`);
  console.log(`Collector: ${account.address}`);
  console.log(`Mode: ${execute ? "EXECUTE" : "dry-run"}`);

  if (token.fee_type === "rehype") {
    const rehype = getAddress(addresses.rehypeDopplerHookInitializer!);
    const hookFees = await publicClient.readContract({
      address: rehype,
      abi: rehypeDopplerHookAbi,
      functionName: "getHookFees",
      args: [token.pool_id as Hex],
    });
    const distribution = await publicClient.readContract({
      address: rehype,
      abi: rehypeDopplerHookAbi,
      functionName: "getFeeDistributionInfo",
      args: [token.pool_id as Hex],
    });
    const routingMode = await publicClient.readContract({
      address: rehype,
      abi: rehypeDopplerHookAbi,
      functionName: "getFeeRoutingMode",
      args: [token.pool_id as Hex],
    });
    const fees0 = hookFees[0];
    const fees1 = hookFees[1];
    const beneficiaryFees0 = hookFees[2];
    const beneficiaryFees1 = hookFees[3];
    const airlockOwnerFees0 = hookFees[4];
    const airlockOwnerFees1 = hookFees[5];
    const mapped = mapPoolFees({
      tokenAddress,
      pairedToken,
      fees0: beneficiaryFees0,
      fees1: beneficiaryFees1,
    });

    console.log("\nRehype hook fee state:");
    console.log(`  fees0: ${formatEther(fees0)}`);
    console.log(`  fees1: ${formatEther(fees1)}`);
    console.log(`  airlockOwnerFees0: ${formatEther(airlockOwnerFees0)}`);
    console.log(`  airlockOwnerFees1: ${formatEther(airlockOwnerFees1)}`);
    console.log(`  routingMode: ${routingMode}`);
    console.log("  fee distribution WAD:");
    console.log(`    asset -> beneficiary: ${distribution[2].toString()}`);
    console.log(`    numeraire -> beneficiary: ${distribution[6].toString()}`);

    console.log("\nBeneficiary fees on Rehype:");
    console.log(`  pool fees0: ${formatEther(beneficiaryFees0)}`);
    console.log(`  pool fees1: ${formatEther(beneficiaryFees1)}`);
    console.log(`  ${token.symbol}: ${formatEther(mapped.tokenFees)}`);
    console.log(`  paired: ${formatEther(mapped.pairedFees)}`);

    if (beneficiaryFees0 === BigInt(0) && beneficiaryFees1 === BigInt(0)) {
      console.log("\nNo beneficiary fees are currently collectable.");
      return;
    }

    const { request, result } = await publicClient.simulateContract({
      address: rehype,
      abi: rehypeDopplerHookAbi,
      functionName: "collectFees",
      args: [tokenAddress],
      account,
    });
    const decoded = decodeBalanceDelta(result);
    console.log("\nSimulation passed:");
    console.log(`  amount0: ${formatEther(decoded.amount0)}`);
    console.log(`  amount1: ${formatEther(decoded.amount1)}`);

    if (!execute) {
      console.log("\nDry-run only. Add --execute to broadcast the transaction.");
      return;
    }

    const hash = await walletClient.writeContract(request);
    console.log(`\nSubmitted: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
    console.log(`Confirmed in block ${receipt.blockNumber}`);
    return;
  }

  const candidates = uniqueAddresses([
    token.locker,
    token.pool_hook,
    addresses.dopplerHookInitializer,
    addresses.v4MulticurveInitializer,
    addresses.v4ScheduledMulticurveInitializer,
    addresses.v4DecayMulticurveInitializer,
    addresses.streamableFeesLocker,
  ]);

  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      const { request, result } = await publicClient.simulateContract({
        address: candidate as Address,
        abi: COLLECT_FEES_ABI,
        functionName: "collectFees",
        args: [token.pool_id as Hex],
        account,
      });
      console.log(`\nSimulation passed on ${candidate}:`);
      console.log(`  fees0: ${formatEther(result[0])}`);
      console.log(`  fees1: ${formatEther(result[1])}`);

      if (!execute) {
        console.log("\nDry-run only. Add --execute to broadcast the transaction.");
        return;
      }

      const hash = await walletClient.writeContract(request);
      console.log(`\nSubmitted: ${hash}`);
      const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
      console.log(`Confirmed in block ${receipt.blockNumber}`);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("No collection contract accepted this pool");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
