/**
 * Interactive Buyback Test Script
 *
 * This script allows you to test the buyback functionality with real funds.
 * It will:
 * 1. Show the buyback wallet address
 * 2. Wait for you to transfer WETH (minimum $1 for testing)
 * 3. Ask for confirmation
 * 4. Execute the buyback and burn
 *
 * Run with: npm run test:buyback:interactive
 */

import { config } from "dotenv";
import { ethers } from "ethers";
import * as readline from "readline";

// Load environment variables
config();

// Contract addresses
const WETH = "0x4200000000000000000000000000000000000006";
const MINI_TOKEN =
  process.env.MINI_TOKEN_ADDRESS ||
  "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";
const BURN_ADDRESS =
  process.env.BURN_ADDRESS || "0x000000000000000000000000000000000000dEaD";
const STATE_VIEW = "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

// Minimum $1 for testing
const TEST_MIN_VALUE_USD = 1;

const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

const PERMIT2_ABI = [
  "function approve(address token, address spender, uint160 amount, uint48 expiration) external",
  "function allowance(address owner, address token, address spender) external view returns (uint160 amount, uint48 expiration, uint48 nonce)",
];

const STATE_VIEW_ABI = [
  "function getSlot0(bytes32 poolId) external view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) external view returns (uint128)",
];

const UNIVERSAL_ROUTER_ABI = [
  {
    inputs: [
      { internalType: "bytes", name: "commands", type: "bytes" },
      { internalType: "bytes[]", name: "inputs", type: "bytes[]" },
      { internalType: "uint256", name: "deadline", type: "uint256" },
    ],
    name: "execute",
    outputs: [],
    stateMutability: "payable",
    type: "function",
  },
];

// MINI/WETH pool configuration (verified)
const MINI_POOL_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc"; // ClankerHookDynamicFeeV2
const MINI_POOL_TICK_SPACING = 200;
const DYNAMIC_FEE_FLAG = 0x800000;

function createReadline(): readline.Interface {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
}

function askQuestion(rl: readline.Interface, question: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.trim().toLowerCase());
    });
  });
}

async function getEthPrice(): Promise<number> {
  const res = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd"
  );
  const data = await res.json();
  return data.ethereum.usd;
}

function getMiniPoolKey(): {
  poolKey: {
    currency0: string;
    currency1: string;
    fee: number;
    tickSpacing: number;
    hooks: string;
  };
  poolId: string;
} {
  const miniLower = MINI_TOKEN.toLowerCase();
  const wethLower = WETH.toLowerCase();
  const currency0 = wethLower < miniLower ? WETH : MINI_TOKEN;
  const currency1 = wethLower < miniLower ? MINI_TOKEN : WETH;

  const poolId = ethers.utils.keccak256(
    ethers.utils.defaultAbiCoder.encode(
      ["address", "address", "uint24", "int24", "address"],
      [currency0, currency1, DYNAMIC_FEE_FLAG, MINI_POOL_TICK_SPACING, MINI_POOL_HOOK]
    )
  );

  return {
    poolKey: {
      currency0,
      currency1,
      fee: DYNAMIC_FEE_FLAG,
      tickSpacing: MINI_POOL_TICK_SPACING,
      hooks: MINI_POOL_HOOK,
    },
    poolId,
  };
}

async function main() {
  const rl = createReadline();

  console.log("\n" + "=".repeat(60));
  console.log("INTERACTIVE BUYBACK TEST");
  console.log("=".repeat(60));
  console.log("\nThis test will execute a real buyback with your funds.");
  console.log("Minimum: $1 worth of WETH\n");

  // Check configuration
  const buybackWallet = process.env.BUYBACK_WALLET_ADDRESS;
  const buybackPrivateKey = process.env.BUYBACK_WALLET_PRIVATE_KEY;

  if (!buybackWallet || !buybackPrivateKey) {
    console.log("❌ ERROR: Buyback wallet not configured.");
    console.log("Please set BUYBACK_WALLET_ADDRESS and BUYBACK_WALLET_PRIVATE_KEY in .env");
    rl.close();
    return;
  }

  // Setup provider and signer
  const rpcUrl = process.env.BASE_RPC_URL || "https://base.publicnode.com";
  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
  const signer = new ethers.Wallet(buybackPrivateKey, provider);

  // Verify signer matches buyback wallet
  const signerAddress = await signer.getAddress();
  if (signerAddress.toLowerCase() !== buybackWallet.toLowerCase()) {
    console.log("❌ ERROR: Private key doesn't match buyback wallet address");
    rl.close();
    return;
  }

  console.log("Configuration:");
  console.log(`   Buyback Wallet: ${buybackWallet}`);
  console.log(`   MINI Token: ${MINI_TOKEN}`);
  console.log(`   Burn Address: ${BURN_ADDRESS}`);
  console.log();

  // Get current balances
  const wethContract = new ethers.Contract(WETH, ERC20_ABI, provider);
  const miniContract = new ethers.Contract(MINI_TOKEN, ERC20_ABI, provider);

  let wethBalance = await wethContract.balanceOf(buybackWallet);
  let miniBalance = await miniContract.balanceOf(buybackWallet);
  const ethBalance = await provider.getBalance(buybackWallet);
  const ethPrice = await getEthPrice();

  const wethValueUsd =
    parseFloat(ethers.utils.formatEther(wethBalance)) * ethPrice;

  console.log("Current Balances:");
  console.log(`   ETH: ${ethers.utils.formatEther(ethBalance)} ETH (for gas)`);
  console.log(
    `   WETH: ${ethers.utils.formatEther(wethBalance)} WETH ($${wethValueUsd.toFixed(2)})`
  );
  console.log(`   MINI: ${ethers.utils.formatEther(miniBalance)} MINI`);
  console.log(`   ETH Price: $${ethPrice.toFixed(2)}`);
  console.log();

  // Check if we have enough WETH
  if (wethValueUsd < TEST_MIN_VALUE_USD) {
    const requiredWeth = TEST_MIN_VALUE_USD / ethPrice;
    console.log(`⚠️  Insufficient WETH. Need at least $${TEST_MIN_VALUE_USD} (~${requiredWeth.toFixed(6)} WETH)`);
    console.log();
    console.log("To proceed, transfer WETH to the buyback wallet:");
    console.log(`   Wallet: ${buybackWallet}`);
    console.log(`   Amount: At least ${requiredWeth.toFixed(6)} WETH`);
    console.log();

    // Wait for transfer
    console.log("Waiting for WETH transfer...");
    console.log("(Press Ctrl+C to cancel)\n");

    let attempts = 0;
    const maxAttempts = 120; // 10 minutes at 5 second intervals

    while (wethValueUsd < TEST_MIN_VALUE_USD && attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 5000));
      wethBalance = await wethContract.balanceOf(buybackWallet);
      const newWethValueUsd =
        parseFloat(ethers.utils.formatEther(wethBalance)) * ethPrice;

      if (newWethValueUsd > wethValueUsd) {
        console.log(
          `   Detected WETH: ${ethers.utils.formatEther(wethBalance)} WETH ($${newWethValueUsd.toFixed(2)})`
        );
      }

      if (newWethValueUsd >= TEST_MIN_VALUE_USD) {
        console.log("\n✅ Sufficient WETH received!");
        break;
      }

      attempts++;
      process.stdout.write(
        `\r   Checking... (${attempts * 5}s elapsed, balance: $${newWethValueUsd.toFixed(2)})`
      );
    }

    // Refresh balance
    wethBalance = await wethContract.balanceOf(buybackWallet);
    const finalWethValueUsd =
      parseFloat(ethers.utils.formatEther(wethBalance)) * ethPrice;

    if (finalWethValueUsd < TEST_MIN_VALUE_USD) {
      console.log("\n❌ Timeout waiting for WETH transfer.");
      rl.close();
      return;
    }
  }

  // Confirm buyback
  console.log("\n" + "-".repeat(60));
  console.log("READY TO EXECUTE BUYBACK");
  console.log("-".repeat(60));

  const finalWethBalance = await wethContract.balanceOf(buybackWallet);
  const finalWethValueUsd =
    parseFloat(ethers.utils.formatEther(finalWethBalance)) * ethPrice;

  console.log(
    `\nWETH to swap: ${ethers.utils.formatEther(finalWethBalance)} WETH ($${finalWethValueUsd.toFixed(2)})`
  );
  console.log("This will:");
  console.log("   1. Swap all WETH for MINI tokens");
  console.log("   2. Send all MINI to the burn address");
  console.log();

  const confirm = await askQuestion(
    rl,
    "Do you want to proceed? (yes/no): "
  );

  if (confirm !== "yes" && confirm !== "y") {
    console.log("\n❌ Buyback cancelled.");
    rl.close();
    return;
  }

  console.log("\n" + "=".repeat(60));
  console.log("EXECUTING BUYBACK");
  console.log("=".repeat(60));

  try {
    // Get pool key
    console.log("\n1. Using MINI/WETH pool...");
    const poolInfo = getMiniPoolKey();
    console.log(`   Pool ID: ${poolInfo.poolId.slice(0, 18)}...`);

    // Approve WETH to Permit2
    console.log("\n2. Approving WETH...");
    const permit2Allowance = await wethContract.allowance(
      signerAddress,
      PERMIT2_ADDRESS
    );

    if (permit2Allowance.lt(finalWethBalance)) {
      console.log("   Approving WETH to Permit2...");
      const wethWithSigner = new ethers.Contract(WETH, ERC20_ABI, signer);
      const approveTx = await wethWithSigner.approve(
        PERMIT2_ADDRESS,
        ethers.constants.MaxUint256
      );
      await approveTx.wait();
      console.log(`   Permit2 approval: ${approveTx.hash}`);
    } else {
      console.log("   WETH already approved");
    }

    // Approve Universal Router on Permit2
    const permit2Contract = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
    const [currentAllowance] = await permit2Contract.allowance(
      signerAddress,
      WETH,
      UNIVERSAL_ROUTER
    );

    if (ethers.BigNumber.from(currentAllowance).lt(finalWethBalance)) {
      console.log("   Approving Universal Router on Permit2...");
      const approvalDeadline = Math.floor(Date.now() / 1000) + 86400 * 30;
      const approveTx = await permit2Contract.approve(
        WETH,
        UNIVERSAL_ROUTER,
        ethers.BigNumber.from(2).pow(160).sub(1),
        approvalDeadline
      );
      await approveTx.wait();
      console.log(`   Router approval: ${approveTx.hash}`);
    } else {
      console.log("   Router already approved");
    }

    // Execute swap
    console.log("\n3. Executing WETH -> MINI swap...");

    const { poolKey } = poolInfo;
    const zeroForOne = WETH.toLowerCase() === poolKey.currency0.toLowerCase();

    // Import SDK modules
    const { Actions, V4Planner } = await import("@uniswap/v4-sdk");
    const { CommandType, RoutePlanner } = await import(
      "@uniswap/universal-router-sdk"
    );

    const v4Planner = new V4Planner();
    const routePlanner = new RoutePlanner();

    const hookData = ethers.utils.defaultAbiCoder.encode(
      ["address", "bytes"],
      [ethers.constants.AddressZero, "0x"]
    );

    const swapConfig = {
      poolKey: {
        currency0: poolKey.currency0,
        currency1: poolKey.currency1,
        fee: poolKey.fee,
        tickSpacing: poolKey.tickSpacing,
        hooks: poolKey.hooks,
      },
      zeroForOne,
      amountIn: finalWethBalance.toString(),
      amountOutMinimum: "0", // Accept any output for test
      hookData,
    };

    v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [swapConfig]);

    const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
    const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;

    v4Planner.addAction(Actions.SETTLE, [
      inputCurrency,
      finalWethBalance.toString(),
      true,
    ]);
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, "0"]);

    const encodedV4Actions = v4Planner.finalize();
    routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);

    const router = new ethers.Contract(
      UNIVERSAL_ROUTER,
      UNIVERSAL_ROUTER_ABI,
      signer
    );
    const deadline = Math.floor(Date.now() / 1000) + 3600;

    const swapTx = await router.execute(
      routePlanner.commands,
      routePlanner.inputs,
      deadline,
      { gasLimit: 800000 }
    );

    console.log(`   Swap tx: ${swapTx.hash}`);
    console.log("   Waiting for confirmation...");
    await swapTx.wait();
    console.log("   ✅ Swap confirmed!");

    // Get MINI balance after swap
    const miniAfterSwap = await miniContract.balanceOf(signerAddress);
    console.log(
      `   MINI received: ${ethers.utils.formatEther(miniAfterSwap)} MINI`
    );

    // Burn MINI
    console.log("\n4. Burning MINI tokens...");

    if (miniAfterSwap.eq(0)) {
      console.log("   ⚠️  No MINI to burn (swap may have failed)");
    } else {
      const miniWithSigner = new ethers.Contract(MINI_TOKEN, ERC20_ABI, signer);
      const burnTx = await miniWithSigner.transfer(BURN_ADDRESS, miniAfterSwap);
      console.log(`   Burn tx: ${burnTx.hash}`);
      console.log("   Waiting for confirmation...");
      await burnTx.wait();
      console.log("   ✅ Burn confirmed!");
    }

    // Final summary
    console.log("\n" + "=".repeat(60));
    console.log("BUYBACK COMPLETE");
    console.log("=".repeat(60));
    console.log(
      `\n   WETH spent: ${ethers.utils.formatEther(finalWethBalance)} WETH`
    );
    console.log(
      `   MINI burned: ${ethers.utils.formatEther(miniAfterSwap)} MINI`
    );
    console.log(`   Swap tx: https://basescan.org/tx/${swapTx.hash}`);
    console.log();
  } catch (error: any) {
    console.error("\n❌ Buyback failed:", error.message);
    if (error.data) {
      console.error("Error data:", error.data);
    }
  }

  rl.close();
}

main().catch(console.error);
