/**
 * Buyback System Test Script
 *
 * This script tests the buyback functionality against the real Base blockchain (read-only).
 * It validates configuration, checks balances, and verifies pool discovery.
 *
 * Run with: npm run test:buyback
 */

import { config } from "dotenv";
import { ethers } from "ethers";

// Load environment variables
config();

// Contract addresses
const WETH = "0x4200000000000000000000000000000000000006";
const MINI_TOKEN = "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";
const BURN_ADDRESS = "0x000000000000000000000000000000000000dEaD";
const STATE_VIEW = "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";

const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
];

const STATE_VIEW_ABI = [
  "function getSlot0(bytes32 poolId) external view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) external view returns (uint128)",
];

// MINI/WETH pool configuration (verified)
const MINI_POOL_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc"; // ClankerHookDynamicFeeV2
const MINI_POOL_TICK_SPACING = 200;
const DYNAMIC_FEE_FLAG = 0x800000;

async function main() {
  console.log("=".repeat(60));
  console.log("MINI TOKEN BUYBACK SYSTEM TEST");
  console.log("=".repeat(60));
  console.log();

  // Setup provider
  const rpcUrl = process.env.BASE_RPC_URL || "https://base.publicnode.com";
  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);

  console.log("1. CONFIGURATION CHECK");
  console.log("-".repeat(40));

  const buybackWallet = process.env.BUYBACK_WALLET_ADDRESS;
  const buybackPrivateKey = process.env.BUYBACK_WALLET_PRIVATE_KEY;
  const cronSecret = process.env.CRON_SECRET;
  const minValueUsd = Number(process.env.BUYBACK_MIN_VALUE_USD) || 100;
  const slippageBps = Number(process.env.BUYBACK_SLIPPAGE_BPS) || 500;
  const cronSchedule = process.env.BUYBACK_CRON_SCHEDULE || "0 14 * * *";

  console.log(`   Buyback Wallet: ${buybackWallet || "NOT SET ❌"}`);
  console.log(`   Private Key: ${buybackPrivateKey ? "SET ✅" : "NOT SET ❌"}`);
  console.log(`   Cron Secret: ${cronSecret ? "SET ✅" : "NOT SET ❌"}`);
  console.log(`   Min Value USD: $${minValueUsd}`);
  console.log(`   Slippage BPS: ${slippageBps} (${slippageBps / 100}%)`);
  console.log(`   Cron Schedule: ${cronSchedule}`);
  console.log();

  console.log("2. NETWORK CHECK");
  console.log("-".repeat(40));

  const network = await provider.getNetwork();
  console.log(`   Chain ID: ${network.chainId}`);
  console.log(`   RPC URL: ${rpcUrl}`);
  console.log(`   Network: ${network.chainId === 8453 ? "Base Mainnet ✅" : "WRONG NETWORK ❌"}`);
  console.log();

  console.log("3. TOKEN CONTRACTS CHECK");
  console.log("-".repeat(40));

  const wethContract = new ethers.Contract(WETH, ERC20_ABI, provider);
  const miniContract = new ethers.Contract(MINI_TOKEN, ERC20_ABI, provider);

  const [wethSymbol, miniSymbol, miniTotalSupply] = await Promise.all([
    wethContract.symbol(),
    miniContract.symbol(),
    miniContract.totalSupply(),
  ]);

  console.log(`   WETH Contract: ${WETH}`);
  console.log(`   WETH Symbol: ${wethSymbol}`);
  console.log(`   MINI Contract: ${MINI_TOKEN}`);
  console.log(`   MINI Symbol: ${miniSymbol}`);
  console.log(`   MINI Total Supply: ${ethers.utils.formatEther(miniTotalSupply)} MINI`);
  console.log();

  console.log("4. BUYBACK WALLET BALANCE");
  console.log("-".repeat(40));

  if (buybackWallet) {
    const [ethBalance, wethBalance] = await Promise.all([
      provider.getBalance(buybackWallet),
      wethContract.balanceOf(buybackWallet),
    ]);

    console.log(`   ETH Balance: ${ethers.utils.formatEther(ethBalance)} ETH`);
    console.log(`   WETH Balance: ${ethers.utils.formatEther(wethBalance)} WETH`);

    // Get ETH price
    try {
      const priceRes = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd"
      );
      const priceData = await priceRes.json();
      const ethPrice = priceData.ethereum.usd;
      const wethValueUsd =
        parseFloat(ethers.utils.formatEther(wethBalance)) * ethPrice;

      console.log(`   ETH Price: $${ethPrice.toFixed(2)}`);
      console.log(`   WETH Value: $${wethValueUsd.toFixed(2)}`);
      console.log(
        `   Threshold Met: ${wethValueUsd >= minValueUsd ? "YES ✅" : "NO ❌"} (min: $${minValueUsd})`
      );
    } catch {
      console.log("   ETH Price: Failed to fetch");
    }
  } else {
    console.log("   ⚠️  Buyback wallet not configured");
  }
  console.log();

  console.log("5. BURNED MINI TOKENS");
  console.log("-".repeat(40));

  const burnedMini = await miniContract.balanceOf(BURN_ADDRESS);
  const burnedPercentage =
    (parseFloat(ethers.utils.formatEther(burnedMini)) /
      parseFloat(ethers.utils.formatEther(miniTotalSupply))) *
    100;

  console.log(`   Burn Address: ${BURN_ADDRESS}`);
  console.log(`   Burned MINI: ${ethers.utils.formatEther(burnedMini)} MINI`);
  console.log(`   Burned %: ${burnedPercentage.toFixed(4)}%`);
  console.log();

  console.log("6. MINI/WETH POOL VERIFICATION");
  console.log("-".repeat(40));

  const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);

  const miniLower = MINI_TOKEN.toLowerCase();
  const wethLower = WETH.toLowerCase();
  const currency0 = wethLower < miniLower ? WETH : MINI_TOKEN;
  const currency1 = wethLower < miniLower ? MINI_TOKEN : WETH;

  // Use hardcoded pool configuration
  const poolId = ethers.utils.keccak256(
    ethers.utils.defaultAbiCoder.encode(
      ["address", "address", "uint24", "int24", "address"],
      [currency0, currency1, DYNAMIC_FEE_FLAG, MINI_POOL_TICK_SPACING, MINI_POOL_HOOK]
    )
  );

  let poolFound = false;

  try {
    const slot0 = await stateView.getSlot0(poolId);
    if (!slot0.sqrtPriceX96.eq(0)) {
      const liquidity = await stateView.getLiquidity(poolId);
      console.log(`   Pool Verified! ✅`);
      console.log(`   Pool ID: ${poolId}`);
      console.log(`   Hook: ${MINI_POOL_HOOK}`);
      console.log(`   Tick Spacing: ${MINI_POOL_TICK_SPACING}`);
      console.log(`   Current Tick: ${slot0.tick}`);
      console.log(`   LP Fee: ${slot0.lpFee / 10000}%`);
      console.log(`   Liquidity: ${liquidity.toString()}`);
      poolFound = true;
    }
  } catch (error) {
    console.log("   ⚠️  Pool verification failed:", error);
  }

  if (!poolFound) {
    console.log("   ⚠️  MINI/WETH pool not found or inactive");
  }
  console.log();

  console.log("=".repeat(60));
  console.log("TEST COMPLETE");
  console.log("=".repeat(60));

  // Summary
  const issues: string[] = [];
  if (!buybackWallet) issues.push("BUYBACK_WALLET_ADDRESS not set");
  if (!buybackPrivateKey) issues.push("BUYBACK_WALLET_PRIVATE_KEY not set");
  if (!cronSecret) issues.push("CRON_SECRET not set");
  if (!poolFound) issues.push("MINI/WETH pool not found");

  if (issues.length > 0) {
    console.log("\n⚠️  ISSUES TO RESOLVE:");
    issues.forEach((issue) => console.log(`   - ${issue}`));
  } else {
    console.log("\n✅ All checks passed! Buyback system is ready.");
  }
}

main().catch(console.error);
