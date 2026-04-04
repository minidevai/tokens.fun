/**
 * Run AFTER making a trade on the test token.
 * Compares balances and shows exactly where fees went.
 */
import { createPublicClient, http, formatEther } from "viem";
import { base } from "viem/chains";
import { getAddresses, rehypeDopplerHookAbi } from "@whetstone-research/doppler-sdk/evm";
import { readFileSync } from "fs";

const RPC = "https://base-mainnet.g.alchemy.com/v2/X_gHKbavtBD5k7LTtSHC9";
const erc20Abi = [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];

async function main() {
  const state = JSON.parse(readFileSync("/tmp/fee-flow-test.json", "utf-8"));
  const TOKEN = state.token;
  const poolId = state.poolId;
  const tracked = state.tracked;
  const before = Object.fromEntries(Object.entries(state.before).map(([k, v]) => [k, { weth: BigInt(v.weth), token: BigInt(v.token) }]));

  const client = createPublicClient({ chain: base, transport: http(RPC) });
  const addrs = getAddresses(8453);
  const WETH = addrs.weth;
  const REHYPE = addrs.rehypeDopplerHookInitializer;

  console.log("Token:", TOKEN);
  console.log("Pool ID:", poolId);

  // Snapshot after
  const after = {};
  for (const [name, addr] of Object.entries(tracked)) {
    const [weth, token] = await Promise.all([
      client.readContract({ address: WETH, abi: erc20Abi, functionName: "balanceOf", args: [addr] }),
      client.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [addr] }),
    ]);
    after[name] = { weth, token };
  }

  // Print diff
  console.log("\n=== FEE FLOW ANALYSIS ===");
  console.log("(positive = received, negative = sent)\n");

  for (const name of Object.keys(after)) {
    const dWeth = after[name].weth - before[name].weth;
    const dToken = after[name].token - before[name].token;
    if (dWeth !== 0n || dToken !== 0n) {
      console.log(`${name}:`);
      if (dWeth !== 0n) console.log(`  WETH: ${dWeth >= 0n ? "+" : ""}${formatEther(dWeth)}`);
      if (dToken !== 0n) console.log(`  TOKEN: ${dToken >= 0n ? "+" : ""}${formatEther(dToken)}`);
    }
  }

  // Check rehype fees after
  const rehypeFeesAfter = await client.readContract({
    address: REHYPE, abi: rehypeDopplerHookAbi, functionName: "getHookFees", args: [poolId]
  });
  console.log("\n=== REHYPE MODULE STATE ===");
  console.log("beneficiaryFees0 (WETH):", formatEther(rehypeFeesAfter[2]));
  console.log("beneficiaryFees1 (TOKEN):", formatEther(rehypeFeesAfter[3]));
  console.log("airlockOwnerFees0:", formatEther(rehypeFeesAfter[4]));
  console.log("airlockOwnerFees1:", formatEther(rehypeFeesAfter[5]));

  // Check dopplerHookInitializer accounting
  const HOOK = addrs.dopplerHookInitializer;
  const accAbi = [
    { name: "getCumulatedFees0", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ type: "uint256" }] },
    { name: "getCumulatedFees1", type: "function", stateMutability: "view", inputs: [{ name: "poolId", type: "bytes32" }], outputs: [{ type: "uint256" }] },
  ];
  const [cum0, cum1] = await Promise.all([
    client.readContract({ address: HOOK, abi: accAbi, functionName: "getCumulatedFees0", args: [poolId] }),
    client.readContract({ address: HOOK, abi: accAbi, functionName: "getCumulatedFees1", args: [poolId] }),
  ]);
  console.log("\n=== DOPPLER HOOK INITIALIZER ===");
  console.log("cumulatedFees0:", formatEther(cum0));
  console.log("cumulatedFees1:", formatEther(cum1));

  console.log("\n=== SUMMARY ===");
  const treasuryDiff = after["Treasury (buybackDst)"].weth - before["Treasury (buybackDst)"].weth;
  console.log("Treasury received WETH:", treasuryDiff > 0n ? "YES (" + formatEther(treasuryDiff) + ")" : "NO");
  console.log("Treasury received TOKEN:", after["Treasury (buybackDst)"].token - before["Treasury (buybackDst)"].token > 0n ? "YES" : "NO");
  console.log("Rehype has beneficiaryFees:", rehypeFeesAfter[2] > 0n || rehypeFeesAfter[3] > 0n ? "YES" : "NO");
  console.log("Hook has cumulatedFees:", cum0 > 0n || cum1 > 0n ? "YES" : "NO");
}

main().catch(e => { console.error(e); process.exit(1); });
