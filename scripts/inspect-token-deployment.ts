import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";
import {
  createPublicClient,
  decodeEventLog,
  formatEther,
  getAddress,
  http,
  isAddress,
  type Hex,
} from "viem";
import { base } from "viem/chains";
import {
  airlockAbi,
  getAddresses,
  rehypeDopplerHookAbi,
} from "@whetstone-research/doppler-sdk/evm";

config({ path: ".env.local" });
config({ path: ".env" });

type TokenRow = {
  token_address: string;
  name: string;
  symbol: string;
  tx_hash: string;
  pool_id: string | null;
  pool_hook: string | null;
  locker: string | null;
  fee_type: string | null;
  paired_token: string | null;
  deployer_address: string;
  token_admin: string;
  original_admin: string | null;
  reward_recipients: unknown;
  buyback_wallet_address: string | null;
  buyback_percent: number | null;
  deployed_at: Date | null;
  created_at: Date;
};

function getRpcUrl() {
  if (process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) {
    return `https://base-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  }
  return "https://base.publicnode.com";
}

function printValue(label: string, value: unknown) {
  console.log(`${label}: ${value ?? "null"}`);
}

async function main() {
  const tokenArg = process.argv.find((arg) => isAddress(arg));
  if (!tokenArg) {
    throw new Error("Usage: npx tsx scripts/inspect-token-deployment.ts <tokenAddress>");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");

  const tokenAddress = getAddress(tokenArg);
  const sql = neon(databaseUrl);
  const rows = await sql`
    select token_address, name, symbol, tx_hash, pool_id, pool_hook, locker,
           fee_type, paired_token, deployer_address, token_admin, original_admin,
           reward_recipients, buyback_wallet_address, buyback_percent,
           deployed_at, created_at
      from deployed_tokens
     where lower(token_address) = lower(${tokenAddress})
     limit 1
  ` as TokenRow[];

  if (rows.length === 0) {
    throw new Error(`Token ${tokenAddress} was not found in deployed_tokens`);
  }

  const token = rows[0];
  const client = createPublicClient({
    chain: base,
    transport: http(getRpcUrl(), { timeout: 60_000 }),
  });
  const addresses = getAddresses(8453);

  console.log("=== DB TOKEN ROW ===");
  printValue("name", token.name);
  printValue("symbol", token.symbol);
  printValue("token", token.token_address);
  printValue("tx_hash", token.tx_hash);
  printValue("pool_id", token.pool_id);
  printValue("pool_hook", token.pool_hook);
  printValue("locker", token.locker);
  printValue("fee_type", token.fee_type);
  printValue("paired_token", token.paired_token);
  printValue("deployer_address", token.deployer_address);
  printValue("token_admin", token.token_admin);
  printValue("original_admin", token.original_admin);
  printValue("buyback_wallet_address", token.buyback_wallet_address);
  printValue("buyback_percent", token.buyback_percent);
  printValue("deployed_at", token.deployed_at?.toISOString());
  printValue("created_at", token.created_at?.toISOString());
  console.log("reward_recipients:", JSON.stringify(token.reward_recipients, null, 2));

  console.log("\n=== DEPLOYMENT TRANSACTION ===");
  const tx = await client.getTransaction({ hash: token.tx_hash as Hex });
  const receipt = await client.getTransactionReceipt({ hash: token.tx_hash as Hex });
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  printValue("hash", tx.hash);
  printValue("from", tx.from);
  printValue("to", tx.to);
  printValue("block", receipt.blockNumber.toString());
  printValue("block_time", new Date(Number(block.timestamp) * 1000).toISOString());
  printValue("status", receipt.status);
  printValue("gas_used", receipt.gasUsed.toString());
  printValue("effective_gas_price", receipt.effectiveGasPrice.toString());
  printValue("basescan", `https://basescan.org/tx/${tx.hash}`);

  console.log("\n=== DECODED AIRLOCK LOGS ===");
  let decodedCount = 0;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== addresses.airlock.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: airlockAbi,
        data: log.data,
        topics: log.topics,
      });
      decodedCount++;
      console.log(JSON.stringify({
        logIndex: log.logIndex,
        eventName: decoded.eventName,
        args: decoded.args,
      }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
    } catch {
      // Ignore non-matching Airlock logs.
    }
  }
  if (decodedCount === 0) console.log("No Airlock logs decoded from deployment receipt.");

  console.log("\n=== ALL RECEIPT LOG ADDRESSES ===");
  receipt.logs.forEach((log, index) => {
    console.log(`${index}. address=${log.address} topic0=${log.topics[0] ?? ""}`);
  });

  if (token.pool_id && token.fee_type === "rehype") {
    const rehype = getAddress(addresses.rehypeDopplerHookInitializer!);
    const [hookFees, distribution, routingMode, poolInfo, airlockOwner] = await Promise.all([
      client.readContract({
        address: rehype,
        abi: rehypeDopplerHookAbi,
        functionName: "getHookFees",
        args: [token.pool_id as Hex],
      }),
      client.readContract({
        address: rehype,
        abi: rehypeDopplerHookAbi,
        functionName: "getFeeDistributionInfo",
        args: [token.pool_id as Hex],
      }),
      client.readContract({
        address: rehype,
        abi: rehypeDopplerHookAbi,
        functionName: "getFeeRoutingMode",
        args: [token.pool_id as Hex],
      }),
      client.readContract({
        address: rehype,
        abi: rehypeDopplerHookAbi,
        functionName: "getPoolInfo",
        args: [token.pool_id as Hex],
      }),
      client.readContract({
        address: addresses.airlock,
        abi: airlockAbi,
        functionName: "owner",
      }),
    ]);

    console.log("\n=== CURRENT REHYPE STATE ===");
    printValue("rehype_initializer", rehype);
    printValue("pool_asset", poolInfo[0]);
    printValue("pool_numeraire", poolInfo[1]);
    printValue("pool_buybackDst", poolInfo[2]);
    printValue("airlock_owner", airlockOwner);
    printValue("routing_mode", routingMode.toString());
    printValue("fees0", formatEther(hookFees[0]));
    printValue("fees1", formatEther(hookFees[1]));
    printValue("beneficiaryFees0", formatEther(hookFees[2]));
    printValue("beneficiaryFees1", formatEther(hookFees[3]));
    printValue("airlockOwnerFees0", formatEther(hookFees[4]));
    printValue("airlockOwnerFees1", formatEther(hookFees[5]));
    printValue("assetFeesToAssetBuybackWad", distribution[0].toString());
    printValue("assetFeesToNumeraireBuybackWad", distribution[1].toString());
    printValue("assetFeesToBeneficiaryWad", distribution[2].toString());
    printValue("assetFeesToLpWad", distribution[3].toString());
    printValue("numeraireFeesToAssetBuybackWad", distribution[4].toString());
    printValue("numeraireFeesToNumeraireBuybackWad", distribution[5].toString());
    printValue("numeraireFeesToBeneficiaryWad", distribution[6].toString());
    printValue("numeraireFeesToLpWad", distribution[7].toString());

    console.log("\n=== CLAIM AUTHORITY SIMULATION ===");
    const candidateCallers = [
      ["deploy tx sender", tx.from],
      ["db deployer_address", token.deployer_address],
      ["db token_admin", token.token_admin],
      ["airlock_owner", airlockOwner],
    ] as const;
    const seen = new Set<string>();
    for (const [label, caller] of candidateCallers) {
      const normalized = caller.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      try {
        const result = await client.simulateContract({
          address: rehype,
          abi: rehypeDopplerHookAbi,
          functionName: "claimAirlockOwnerFees",
          args: [tokenAddress],
          account: caller as Hex,
        });
        console.log(`${label} (${caller}) can simulate claimAirlockOwnerFees: YES`);
        console.log(`  fees0: ${formatEther(result.result[0])}`);
        console.log(`  fees1: ${formatEther(result.result[1])}`);
      } catch (error) {
        const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
        console.log(`${label} (${caller}) can simulate claimAirlockOwnerFees: NO - ${message}`);
      }
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
