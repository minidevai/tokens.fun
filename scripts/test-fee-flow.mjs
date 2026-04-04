/**
 * Test: Deploy a clean token, snapshot all balances, make ONE trade, snapshot again.
 * This tells us exactly where every fee goes.
 */
import { createPublicClient, createWalletClient, http, parseEther, formatEther, encodeAbiParameters, keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { DopplerSDK, getAddresses, getAirlockBeneficiary, rehypeDopplerHookAbi } from "@whetstone-research/doppler-sdk/evm";

const GAS_KEY = "0x7f44ff0cea3cfd74ae8f8fa0e58a2b99dcb39885c5be6a6e1ae81967c699821e";
const TREASURY = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
const BUYBACK = "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1";
const RPC = "https://base-mainnet.g.alchemy.com/v2/X_gHKbavtBD5k7LTtSHC9";

const erc20Abi = [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];

async function getBalances(client, tokenAddr, wethAddr, addresses) {
  const results = {};
  for (const [name, addr] of Object.entries(addresses)) {
    const [weth, token] = await Promise.all([
      client.readContract({ address: wethAddr, abi: erc20Abi, functionName: "balanceOf", args: [addr] }),
      client.readContract({ address: tokenAddr, abi: erc20Abi, functionName: "balanceOf", args: [addr] }),
    ]);
    results[name] = { weth, token };
  }
  return results;
}

function printBalances(label, balances) {
  console.log(`\n=== ${label} ===`);
  for (const [name, { weth, token }] of Object.entries(balances)) {
    console.log(`  ${name}: WETH=${formatEther(weth)} TOKEN=${formatEther(token)}`);
  }
}

function printDiff(before, after) {
  console.log("\n=== DIFF (after - before) ===");
  for (const name of Object.keys(after)) {
    const dWeth = after[name].weth - before[name].weth;
    const dToken = after[name].token - before[name].token;
    if (dWeth !== 0n || dToken !== 0n) {
      console.log(`  ${name}: WETH=${dWeth >= 0n ? "+" : ""}${formatEther(dWeth)} TOKEN=${dToken >= 0n ? "+" : ""}${formatEther(dToken)}`);
    }
  }
}

async function main() {
  const account = privateKeyToAccount(GAS_KEY);
  const publicClient = createPublicClient({ chain: base, transport: http(RPC, { timeout: 120_000 }) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(RPC, { timeout: 120_000 }) });
  const sdk = new DopplerSDK({ publicClient, walletClient, chainId: 8453 });
  const addrs = getAddresses(8453);
  const airlockBen = await getAirlockBeneficiary(publicClient);
  const WETH = addrs.weth;
  const REHYPE = addrs.rehypeDopplerHookInitializer;
  const HOOK = addrs.dopplerHookInitializer;

  console.log("=== STEP 1: DEPLOY CLEAN TOKEN ===");

  const WAD = parseEther("1");
  const beneficiaries = [
    { beneficiary: account.address, shares: parseEther("0.76") },
    { beneficiary: BUYBACK, shares: parseEther("0.19") },
    { beneficiary: airlockBen.beneficiary, shares: parseEther("0.05") },
  ].sort((a, b) => a.beneficiary.toLowerCase() < b.beneficiary.toLowerCase() ? -1 : 1);

  const result = await sdk.factory.createMulticurve({
    token: { name: "Fee Flow Test", symbol: "FFTEST", tokenURI: "ipfs://bafkreiholzgxjkgmr4lnxk5xb4xwknz4b6xdwlgji65hyzir7bqcilsqy", yearlyMintRate: 0n },
    sale: { initialSupply: parseEther("100000000000"), numTokensToSell: parseEther("100000000000"), numeraire: WETH },
    pool: {
      fee: 10000, tickSpacing: 200,
      curves: [
        { tickLower: -230400, tickUpper: -214000, numPositions: 5, shares: parseEther("0.10") },
        { tickLower: -214000, tickUpper: -155000, numPositions: 10, shares: parseEther("0.50") },
        { tickLower: -202000, tickUpper: -155000, numPositions: 5, shares: parseEther("0.15") },
        { tickLower: -155000, tickUpper: -120000, numPositions: 5, shares: parseEther("0.20") },
        { tickLower: -141000, tickUpper: -120000, numPositions: 3, shares: parseEther("0.05") },
      ],
      beneficiaries,
    },
    initializer: {
      type: "rehype",
      config: {
        hookAddress: addrs.rehypeDopplerHookInitializer,
        buybackDestination: TREASURY,
        startFee: 10000, endFee: 10000, durationSeconds: 0,
        feeRoutingMode: "directBuyback",
        feeDistributionInfo: {
          assetFeesToAssetBuybackWad: 0n,
          assetFeesToNumeraireBuybackWad: parseEther("0.45"),
          assetFeesToBeneficiaryWad: parseEther("0.55"),
          assetFeesToLpWad: 0n,
          numeraireFeesToAssetBuybackWad: 0n,
          numeraireFeesToNumeraireBuybackWad: parseEther("0.45"),
          numeraireFeesToBeneficiaryWad: parseEther("0.55"),
          numeraireFeesToLpWad: 0n,
        },
      },
    },
    governance: { type: "noOp" },
    migration: { type: "noOp" },
    userAddress: account.address,
  });

  const TOKEN = result.tokenAddress;
  console.log("Token:", TOKEN);
  console.log("Pool:", result.poolId);
  console.log("Tx:", result.transactionHash);

  // Find poolId
  const c0 = WETH.toLowerCase() < TOKEN.toLowerCase() ? WETH : TOKEN;
  const c1 = WETH.toLowerCase() < TOKEN.toLowerCase() ? TOKEN : WETH;
  const poolId = keccak256(encodeAbiParameters(
    [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
    [c0, c1, 0x800000, 200, HOOK]
  ));
  console.log("Computed poolId:", poolId);

  // All addresses we want to track
  const tracked = {
    "Treasury (buybackDst)": TREASURY,
    "Creator (deployer)": account.address,
    "Buyback wallet": BUYBACK,
    "Doppler protocol": airlockBen.beneficiary,
    "dopplerHookInitializer": HOOK,
    "rehypeDopplerHookInit": REHYPE,
    "PoolManager": addrs.poolManager,
  };

  console.log("\n=== STEP 2: SNAPSHOT BEFORE TRADE ===");
  const before = await getBalances(publicClient, TOKEN, WETH, tracked);
  printBalances("BEFORE TRADE", before);

  // Check rehype beneficiaryFees before
  const rehypeFeesBefore = await publicClient.readContract({
    address: REHYPE, abi: rehypeDopplerHookAbi, functionName: "getHookFees", args: [poolId]
  });
  console.log("\nRehype beneficiaryFees BEFORE:");
  console.log("  fees0:", formatEther(rehypeFeesBefore[2]), "fees1:", formatEther(rehypeFeesBefore[3]));

  console.log("\n=== STEP 3: EXECUTE ONE TRADE ===");
  console.log("Buying token with ~0.0003 ETH...");

  // We need to do a swap. Use the Universal Router pattern from baseSwap
  // For simplicity, just use the SDK quoter and execute
  // Actually let's just print "make a trade manually" and wait
  console.log("\n*** MAKE A TRADE NOW ***");
  console.log("Go to: http://localhost:3002/coin/" + TOKEN);
  console.log("Buy with 0.0003 ETH, then come back and run:");
  console.log("node scripts/test-fee-flow-after.mjs " + TOKEN + " " + poolId);

  // Save state for after script
  const fs = await import("fs");
  fs.writeFileSync("/tmp/fee-flow-test.json", JSON.stringify({
    token: TOKEN,
    poolId,
    tracked,
    before: Object.fromEntries(Object.entries(before).map(([k, v]) => [k, { weth: v.weth.toString(), token: v.token.toString() }])),
  }));
  console.log("\nState saved to /tmp/fee-flow-test.json");
}

main().catch(e => { console.error(e); process.exit(1); });
