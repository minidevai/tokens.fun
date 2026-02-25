/**
 * Execute Buyback Now
 *
 * This script executes the buyback immediately without any prompts.
 * Use this after you've already transferred WETH to the buyback wallet.
 *
 * Run with: npx tsx scripts/execute-buyback-now.ts
 */

import { config } from "dotenv";
import { ethers } from "ethers";

// Load environment variables
config();

// Contract addresses
const WETH = "0x4200000000000000000000000000000000000006";
const MINI_TOKEN =
  process.env.MINI_TOKEN_ADDRESS ||
  "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07";
const BURN_ADDRESS =
  process.env.BURN_ADDRESS || "0x000000000000000000000000000000000000dEaD";
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

// MINI/WETH pool configuration (verified)
const MINI_POOL_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
const MINI_POOL_TICK_SPACING = 200;
const DYNAMIC_FEE_FLAG = 0x800000;

const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
];

const PERMIT2_ABI = [
  "function approve(address token, address spender, uint160 amount, uint48 expiration) external",
  "function allowance(address owner, address token, address spender) external view returns (uint160 amount, uint48 expiration, uint48 nonce)",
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
  console.log("\n" + "=".repeat(60));
  console.log("EXECUTE BUYBACK NOW");
  console.log("=".repeat(60));

  // Check configuration
  const buybackWallet = process.env.BUYBACK_WALLET_ADDRESS;
  const buybackPrivateKey = process.env.BUYBACK_WALLET_PRIVATE_KEY;

  if (!buybackWallet || !buybackPrivateKey) {
    console.log("\n❌ ERROR: Buyback wallet not configured.");
    return;
  }

  // Setup provider and signer
  const rpcUrl = process.env.BASE_RPC_URL || "https://base.publicnode.com";
  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
  const signer = new ethers.Wallet(buybackPrivateKey, provider);
  const signerAddress = await signer.getAddress();

  console.log(`\nBuyback Wallet: ${buybackWallet}`);

  // Get balances
  const wethContract = new ethers.Contract(WETH, ERC20_ABI, provider);
  const miniContract = new ethers.Contract(MINI_TOKEN, ERC20_ABI, provider);

  const wethBalance = await wethContract.balanceOf(buybackWallet);
  const ethBalance = await provider.getBalance(buybackWallet);
  const miniBalanceBefore = await miniContract.balanceOf(buybackWallet);

  // Get ETH price
  const priceRes = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd"
  );
  const priceData = await priceRes.json();
  const ethPrice = priceData.ethereum.usd;
  const wethValueUsd = parseFloat(ethers.utils.formatEther(wethBalance)) * ethPrice;

  console.log(`ETH Balance: ${ethers.utils.formatEther(ethBalance)} ETH (for gas)`);
  console.log(`WETH Balance: ${ethers.utils.formatEther(wethBalance)} WETH ($${wethValueUsd.toFixed(2)})`);
  console.log(`MINI Balance: ${ethers.utils.formatEther(miniBalanceBefore)} MINI`);

  if (wethBalance.eq(0)) {
    console.log("\n❌ No WETH to swap. Transfer WETH to the buyback wallet first.");
    return;
  }

  if (ethBalance.eq(0)) {
    console.log("\n❌ No ETH for gas. Transfer ETH to the buyback wallet first.");
    return;
  }

  console.log("\n" + "=".repeat(60));
  console.log("EXECUTING BUYBACK");
  console.log("=".repeat(60));

  try {
    // Get pool key
    console.log("\n1. Using MINI/WETH pool...");
    const { poolKey, poolId } = getMiniPoolKey();
    console.log(`   Pool ID: ${poolId.slice(0, 18)}...`);

    // Approve WETH to Permit2
    console.log("\n2. Approving WETH...");
    const wethWithSigner = new ethers.Contract(WETH, ERC20_ABI, signer);
    const permit2Allowance = await wethWithSigner.allowance(signerAddress, PERMIT2_ADDRESS);

    if (permit2Allowance.lt(wethBalance)) {
      console.log("   Approving WETH to Permit2...");
      const approveTx = await wethWithSigner.approve(PERMIT2_ADDRESS, ethers.constants.MaxUint256);
      await approveTx.wait();
      console.log(`   Permit2 approval: ${approveTx.hash}`);
    } else {
      console.log("   WETH already approved to Permit2");
    }

    // Approve Universal Router on Permit2
    const permit2Contract = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
    const [currentAllowance] = await permit2Contract.allowance(signerAddress, WETH, UNIVERSAL_ROUTER);

    if (ethers.BigNumber.from(currentAllowance).lt(wethBalance)) {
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
      console.log("   Router already approved on Permit2");
    }

    // Execute swap
    console.log("\n3. Executing WETH -> MINI swap...");

    const zeroForOne = WETH.toLowerCase() === poolKey.currency0.toLowerCase();

    // Import SDK modules
    const { Actions, V4Planner } = await import("@uniswap/v4-sdk");
    const { CommandType, RoutePlanner } = await import("@uniswap/universal-router-sdk");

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
      amountIn: wethBalance.toString(),
      amountOutMinimum: "0",
      hookData,
    };

    v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [swapConfig]);

    const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
    const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;

    v4Planner.addAction(Actions.SETTLE, [inputCurrency, wethBalance.toString(), true]);
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, "0"]);

    const encodedV4Actions = v4Planner.finalize();
    routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);

    const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);
    const deadline = Math.floor(Date.now() / 1000) + 3600;

    // Estimate gas first
    let gasLimit;
    try {
      const estimatedGas = await router.estimateGas.execute(
        routePlanner.commands,
        routePlanner.inputs,
        deadline
      );
      gasLimit = estimatedGas.mul(120).div(100); // Add 20% buffer
      console.log(`   Estimated gas: ${estimatedGas.toString()} (using ${gasLimit.toString()})`);
    } catch {
      gasLimit = 400000; // Lower fallback
      console.log(`   Using default gas: ${gasLimit}`);
    }

    const swapTx = await router.execute(
      routePlanner.commands,
      routePlanner.inputs,
      deadline,
      { gasLimit }
    );

    console.log(`   Swap tx: ${swapTx.hash}`);
    console.log("   Waiting for confirmation...");
    const swapReceipt = await swapTx.wait();
    
    if (swapReceipt.status === 0) {
      console.log("   ❌ Swap transaction reverted!");
      return;
    }
    console.log("   ✅ Swap confirmed!");

    // Get MINI balance after swap
    const miniAfterSwap = await miniContract.balanceOf(signerAddress);
    console.log(`   MINI received: ${ethers.utils.formatEther(miniAfterSwap)} MINI`);

    // Burn MINI
    console.log("\n4. Burning MINI tokens...");

    if (miniAfterSwap.eq(0)) {
      console.log("   ⚠️  No MINI to burn");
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
    console.log(`\n   WETH spent: ${ethers.utils.formatEther(wethBalance)} WETH ($${wethValueUsd.toFixed(2)})`);
    console.log(`   MINI burned: ${ethers.utils.formatEther(miniAfterSwap)} MINI`);
    console.log(`\n   Swap tx: https://basescan.org/tx/${swapTx.hash}`);
    console.log();

  } catch (error: any) {
    console.error("\n❌ Buyback failed:", error.message);
    if (error.data) {
      console.error("Error data:", error.data);
    }
  }
}

main().catch(console.error);
