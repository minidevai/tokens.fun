import { ethers } from "ethers";
import { BUYBACK_CONFIG, validateBuybackConfig } from "../config/buybackConfig";

// Contract ABIs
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

// Uniswap V4 contracts on Base
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
const STATE_VIEW = "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";

// MINI/WETH pool configuration (discovered and verified)
// Pool ID: 0xfed529a05983c16caaa2337cd9304997f76fba3e525a4af38c77deb30ac9574d
const MINI_POOL_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc"; // ClankerHookDynamicFeeV2
const MINI_POOL_TICK_SPACING = 200;
const DYNAMIC_FEE_FLAG = 0x800000;

const STATE_VIEW_ABI = [
  "function getSlot0(bytes32 poolId) external view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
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

export interface BuybackResult {
  success: boolean;
  skipped?: boolean;
  reason?: string;
  wethBalance?: string;
  wethValueUsd?: number;
  miniReceived?: string;
  miniBurned?: string;
  swapTxHash?: string;
  burnTxHash?: string;
  error?: string;
}

/**
 * Get ETH price in USD from Coingecko
 */
export async function getEthPriceUsd(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 60 } }
    );

    if (!res.ok) {
      throw new Error(`Coingecko API error: ${res.status}`);
    }

    const data = await res.json();
    return data.ethereum.usd;
  } catch (error) {
    console.error("[Buyback] Failed to fetch ETH price:", error);
    throw error;
  }
}

/**
 * Get WETH balance of the buyback wallet
 */
export async function getWethBalance(
  provider: ethers.providers.Provider
): Promise<ethers.BigNumber> {
  const wethContract = new ethers.Contract(
    BUYBACK_CONFIG.weth,
    ERC20_ABI,
    provider
  );

  return wethContract.balanceOf(BUYBACK_CONFIG.buybackWallet);
}

/**
 * Check if the buyback threshold is met
 */
export async function isThresholdMet(
  wethBalance: ethers.BigNumber,
  ethPriceUsd: number
): Promise<{ met: boolean; valueUsd: number }> {
  const wethAmount = parseFloat(ethers.utils.formatEther(wethBalance));
  const valueUsd = wethAmount * ethPriceUsd;

  return {
    met: valueUsd >= BUYBACK_CONFIG.minValueUsd,
    valueUsd,
  };
}

/**
 * Get the MINI/WETH pool key (hardcoded for efficiency)
 */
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
  const miniToken = BUYBACK_CONFIG.miniToken.toLowerCase();
  const weth = BUYBACK_CONFIG.weth.toLowerCase();

  const currency0 = weth < miniToken ? BUYBACK_CONFIG.weth : BUYBACK_CONFIG.miniToken;
  const currency1 = weth < miniToken ? BUYBACK_CONFIG.miniToken : BUYBACK_CONFIG.weth;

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

/**
 * Estimate expected MINI output from pool price for slippage calculation.
 * Uses sqrtPriceX96 from the pool's slot0 to derive an approximate output.
 */
async function estimateSwapOutput(
  provider: ethers.providers.Provider,
  poolId: string,
  wethAmount: ethers.BigNumber,
  zeroForOne: boolean
): Promise<ethers.BigNumber> {
  try {
    const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
    const slot0 = await stateView.getSlot0(poolId);
    const sqrtPriceX96 = ethers.BigNumber.from(slot0.sqrtPriceX96);

    if (sqrtPriceX96.eq(0)) {
      console.warn("[Buyback] Pool sqrtPriceX96 is 0, cannot estimate output");
      return ethers.BigNumber.from(0);
    }

    // sqrtPriceX96 represents sqrt(token1/token0) * 2^96
    // price = (sqrtPriceX96 / 2^96)^2 = sqrtPriceX96^2 / 2^192
    // If zeroForOne (selling currency0 for currency1): output ≈ input * price
    // If oneForZero (selling currency1 for currency0): output ≈ input / price
    const Q96 = ethers.BigNumber.from(2).pow(96);

    if (zeroForOne) {
      // Selling currency0 (WETH) for currency1 (MINI)
      // output ≈ input * sqrtPrice^2 / 2^192
      return wethAmount.mul(sqrtPriceX96).div(Q96).mul(sqrtPriceX96).div(Q96);
    } else {
      // Selling currency1 (WETH) for currency0 (MINI)
      // output ≈ input * 2^192 / sqrtPrice^2
      return wethAmount.mul(Q96).div(sqrtPriceX96).mul(Q96).div(sqrtPriceX96);
    }
  } catch (error) {
    console.error("[Buyback] Failed to estimate swap output:", error);
    return ethers.BigNumber.from(0);
  }
}

/**
 * Swap WETH for MINI tokens
 */
export async function swapWethForMini(
  signer: ethers.Signer,
  wethAmount: ethers.BigNumber
): Promise<{ success: boolean; txHash?: string; miniReceived?: string; error?: string }> {
  try {
    const provider = signer.provider!;
    const walletAddress = await signer.getAddress();

    console.log("[Buyback] Starting WETH -> MINI swap");
    console.log("[Buyback] WETH amount:", ethers.utils.formatEther(wethAmount));

    // Get the MINI pool key (hardcoded for efficiency)
    const { poolKey, poolId } = getMiniPoolKey();
    console.log("[Buyback] Using pool:", poolId);
    const zeroForOne = BUYBACK_CONFIG.weth.toLowerCase() === poolKey.currency0.toLowerCase();

    // Approve WETH to Permit2
    const wethContract = new ethers.Contract(BUYBACK_CONFIG.weth, ERC20_ABI, signer);
    const permit2Allowance = await wethContract.allowance(walletAddress, PERMIT2_ADDRESS);

    if (permit2Allowance.lt(wethAmount)) {
      console.log("[Buyback] Approving WETH to Permit2...");
      const approveTx = await wethContract.approve(PERMIT2_ADDRESS, ethers.constants.MaxUint256);
      await approveTx.wait();
      console.log("[Buyback] Permit2 approval confirmed");
    }

    // Approve Universal Router on Permit2
    const permit2Contract = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
    const [currentAllowance] = await permit2Contract.allowance(
      walletAddress,
      BUYBACK_CONFIG.weth,
      UNIVERSAL_ROUTER
    );

    if (ethers.BigNumber.from(currentAllowance).lt(wethAmount)) {
      console.log("[Buyback] Approving Universal Router on Permit2...");
      const approvalDeadline = Math.floor(Date.now() / 1000) + 86400 * 30;
      const approveTx = await permit2Contract.approve(
        BUYBACK_CONFIG.weth,
        UNIVERSAL_ROUTER,
        ethers.BigNumber.from(2).pow(160).sub(1),
        approvalDeadline
      );
      await approveTx.wait();
      console.log("[Buyback] Universal Router approval confirmed");
    }

    // Import SDK modules dynamically
    const { Actions, V4Planner } = await import("@uniswap/v4-sdk");
    const { CommandType, RoutePlanner } = await import("@uniswap/universal-router-sdk");

    const v4Planner = new V4Planner();
    const routePlanner = new RoutePlanner();

    // Estimate expected output and apply slippage tolerance
    const estimatedOutput = await estimateSwapOutput(provider, poolId, wethAmount, zeroForOne);

    if (!estimatedOutput.gt(0)) {
      console.error("[Buyback] Could not estimate output — aborting swap to prevent sandwich attacks");
      return { success: false, error: "Failed to estimate swap output. Swap aborted to prevent front-running." };
    }

    // Apply slippage: minOut = estimated * (10000 - slippageBps) / 10000
    const minAmountOut = estimatedOutput
      .mul(10000 - BUYBACK_CONFIG.slippageBps)
      .div(10000);
    console.log("[Buyback] Estimated MINI output:", ethers.utils.formatEther(estimatedOutput));
    console.log("[Buyback] Min output after", BUYBACK_CONFIG.slippageBps / 100, "% slippage:", ethers.utils.formatEther(minAmountOut));

    // Prepare hook data for Clanker hooks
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
      amountIn: wethAmount.toString(),
      amountOutMinimum: minAmountOut.toString(),
      hookData,
    };

    v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [swapConfig]);

    const inputCurrency = zeroForOne ? poolKey.currency0 : poolKey.currency1;
    const outputCurrency = zeroForOne ? poolKey.currency1 : poolKey.currency0;

    v4Planner.addAction(Actions.SETTLE, [inputCurrency, wethAmount.toString(), true]);
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, minAmountOut.toString()]);

    const encodedV4Actions = v4Planner.finalize();
    routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);

    const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);
    const deadline = Math.floor(Date.now() / 1000) + 3600;

    // Snapshot MINI balance before swap to calculate actual delta
    const miniContract = new ethers.Contract(BUYBACK_CONFIG.miniToken, ERC20_ABI, provider);
    const miniBalanceBefore = await miniContract.balanceOf(walletAddress);

    console.log("[Buyback] Executing swap...");
    const tx = await router.execute(
      routePlanner.commands,
      routePlanner.inputs,
      deadline,
      { gasLimit: 800000 }
    );

    console.log("[Buyback] Swap tx submitted:", tx.hash);
    const receipt = await tx.wait();

    if (receipt.status === 0) {
      return { success: false, error: "Swap transaction reverted" };
    }

    // Calculate actual MINI received (delta, not total balance)
    const miniBalanceAfter = await miniContract.balanceOf(walletAddress);
    const miniReceived = miniBalanceAfter.sub(miniBalanceBefore);

    console.log("[Buyback] Swap successful, MINI received:", ethers.utils.formatEther(miniReceived));

    return {
      success: true,
      txHash: tx.hash,
      miniReceived: ethers.utils.formatEther(miniReceived),
    };
  } catch (error: any) {
    console.error("[Buyback] Swap error:", error);
    return {
      success: false,
      error: error.message || "Swap failed",
    };
  }
}

/**
 * Burn MINI tokens by sending to dead address
 */
export async function burnMiniTokens(
  signer: ethers.Signer
): Promise<{ success: boolean; txHash?: string; amountBurned?: string; error?: string }> {
  try {
    const walletAddress = await signer.getAddress();
    const miniContract = new ethers.Contract(BUYBACK_CONFIG.miniToken, ERC20_ABI, signer);

    const miniBalance = await miniContract.balanceOf(walletAddress);

    if (miniBalance.eq(0)) {
      return { success: false, error: "No MINI tokens to burn" };
    }

    console.log("[Buyback] Burning MINI tokens:", ethers.utils.formatEther(miniBalance));

    const tx = await miniContract.transfer(BUYBACK_CONFIG.burnAddress, miniBalance);
    console.log("[Buyback] Burn tx submitted:", tx.hash);

    await tx.wait();

    console.log("[Buyback] Burn successful");

    return {
      success: true,
      txHash: tx.hash,
      amountBurned: ethers.utils.formatEther(miniBalance),
    };
  } catch (error: any) {
    console.error("[Buyback] Burn error:", error);
    return {
      success: false,
      error: error.message || "Burn failed",
    };
  }
}

/**
 * Main buyback execution function
 */
export async function checkAndExecuteBuyback(): Promise<BuybackResult> {
  console.log("[Buyback] Starting buyback check...");

  // Validate configuration
  const configValidation = validateBuybackConfig();
  if (!configValidation.valid) {
    return {
      success: false,
      error: `Configuration errors: ${configValidation.errors.join(", ")}`,
    };
  }

  try {
    // Setup provider and signer
    const rpcUrl = BUYBACK_CONFIG.rpcUrl;
    console.log("[Buyback] RPC URL:", rpcUrl ? `${rpcUrl.substring(0, 40)}...` : "NOT SET");
    // Use StaticJsonRpcProvider to completely skip network auto-detection
    // JsonRpcProvider's eth_chainId call times out in Vercel serverless
    const provider = new ethers.providers.StaticJsonRpcProvider(rpcUrl, {
      name: "base",
      chainId: BUYBACK_CONFIG.chainId,
    });
    const signer = new ethers.Wallet(BUYBACK_CONFIG.buybackPrivateKey!, provider);

    // Check for leftover MINI from a previous run where swap succeeded but burn failed
    const miniContract = new ethers.Contract(BUYBACK_CONFIG.miniToken, ERC20_ABI, provider);
    const walletAddress = await signer.getAddress();
    const leftoverMini = await miniContract.balanceOf(walletAddress);
    if (leftoverMini.gt(0)) {
      console.log("[Buyback] Found leftover MINI from previous run:", ethers.utils.formatEther(leftoverMini));
      const burnResult = await burnMiniTokens(signer);
      if (burnResult.success) {
        console.log("[Buyback] Leftover MINI burned successfully");
      } else {
        console.error("[Buyback] Failed to burn leftover MINI:", burnResult.error);
      }
    }

    // Get WETH balance
    const wethBalance = await getWethBalance(provider);
    const wethBalanceFormatted = ethers.utils.formatEther(wethBalance);
    console.log("[Buyback] WETH balance:", wethBalanceFormatted);

    if (wethBalance.eq(0)) {
      // If we burned leftover MINI above, report that
      if (leftoverMini.gt(0)) {
        return {
          success: true,
          miniBurned: ethers.utils.formatEther(leftoverMini),
          wethBalance: wethBalanceFormatted,
          wethValueUsd: 0,
        };
      }
      return {
        success: true,
        skipped: true,
        reason: "No WETH balance in buyback wallet",
        wethBalance: wethBalanceFormatted,
        wethValueUsd: 0,
      };
    }

    // Get ETH price and check threshold
    const ethPriceUsd = await getEthPriceUsd();
    const { met, valueUsd } = await isThresholdMet(wethBalance, ethPriceUsd);

    console.log("[Buyback] WETH value: $", valueUsd.toFixed(2));
    console.log("[Buyback] Threshold: $", BUYBACK_CONFIG.minValueUsd);

    if (!met) {
      return {
        success: true,
        skipped: true,
        reason: `Threshold not met: $${valueUsd.toFixed(2)} < $${BUYBACK_CONFIG.minValueUsd}`,
        wethBalance: wethBalanceFormatted,
        wethValueUsd: valueUsd,
      };
    }

    console.log("[Buyback] Threshold met, executing buyback...");

    // Execute swap: WETH -> MINI
    const swapResult = await swapWethForMini(signer, wethBalance);
    if (!swapResult.success) {
      return {
        success: false,
        error: `Swap failed: ${swapResult.error}`,
        wethBalance: wethBalanceFormatted,
        wethValueUsd: valueUsd,
      };
    }

    // Execute burn: MINI -> dead address
    const burnResult = await burnMiniTokens(signer);
    if (!burnResult.success) {
      return {
        success: false,
        error: `Burn failed: ${burnResult.error}`,
        wethBalance: wethBalanceFormatted,
        wethValueUsd: valueUsd,
        miniReceived: swapResult.miniReceived,
        swapTxHash: swapResult.txHash,
      };
    }

    console.log("[Buyback] Buyback and burn completed successfully!");

    return {
      success: true,
      wethBalance: wethBalanceFormatted,
      wethValueUsd: valueUsd,
      miniReceived: swapResult.miniReceived,
      miniBurned: burnResult.amountBurned,
      swapTxHash: swapResult.txHash,
      burnTxHash: burnResult.txHash,
    };
  } catch (error: any) {
    console.error("[Buyback] Unexpected error:", error);
    return {
      success: false,
      error: error.message || "Unexpected error during buyback",
    };
  }
}
