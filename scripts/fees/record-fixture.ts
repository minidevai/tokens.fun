import * as dotenv from "dotenv";
import { writeFileSync, mkdirSync } from "fs";
import { createPublicClient } from "viem";
import { chainTransport } from "../../lib/launch/chainRpc";
import { getChain } from "../../lib/chains/registry";
import { LOCKER_READ_ABI } from "../../lib/fees/abi";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

// usage: npx tsx scripts/fees/record-fixture.ts <chainId> <txHash> <name>
async function main() {
  const [chainIdArg, hash, name] = process.argv.slice(2);
  const chainId = Number(chainIdArg);
  const client = createPublicClient({ chain: getChain(chainId).viemChain, transport: chainTransport(chainId) });
  const receipt = await client.getTransactionReceipt({ hash: hash as `0x${string}` });
  const tokens = new Map<string, { locker: string }>();
  for (const l of receipt.logs) {
    if (l.topics[0] === "0x21d15f71483b597e8f0009e83b90b2117f6f98c185d7173857dddcae5eb8546a") {
      tokens.set(("0x" + l.topics[1]!.slice(26)).toLowerCase(), { locker: l.address.toLowerCase() });
    }
  }
  const rewards: Record<string, { recipients: string[]; currency0: string }> = {};
  for (const [token, { locker }] of tokens) {
    const r = await client.readContract({ address: locker as `0x${string}`, abi: LOCKER_READ_ABI, functionName: "tokenRewards", args: [token as `0x${string}`] });
    rewards[token] = { recipients: r.rewardRecipients.map((a) => a.toLowerCase()), currency0: r.poolKey.currency0.toLowerCase() };
  }
  mkdirSync("lib/fees/__tests__/fixtures", { recursive: true });
  writeFileSync(
    `lib/fees/__tests__/fixtures/${name}.json`,
    JSON.stringify({ chainId, hash, logs: receipt.logs.map((l) => ({ address: l.address.toLowerCase(), topics: l.topics, data: l.data, logIndex: l.logIndex })), rewards }, null, 1),
  );
  console.log(`wrote ${name}: ${receipt.logs.length} logs, ${tokens.size} claimed tokens`);
}
main().catch((e) => { console.error(e); process.exit(1); });
