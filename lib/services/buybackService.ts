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

// MINI/WETH pool configuration (discovered and verified)
// Pool ID: 0xfed529a05983c16caaa2337cd9304997f76fba3e525a4af38c77deb30ac9574d
const MINI_POOL_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc"; // ClankerHookDynamicFeeV2
const MINI_POOL_TICK_SPACING = 200;
const DYNAMIC_FEE_FLAG = 0x800000;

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

    // Calculate minimum output with slippage
    const slippageMultiplier = 10000 - BUYBACK_CONFIG.slippageBps;
    const minAmountOut = ethers.BigNumber.from(0); // Accept any output for buyback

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

    const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
    const MSG_SENDER = "0x0000000000000000000000000000000000000001";

    v4Planner.addAction(Actions.SETTLE, [inputCurrency, wethAmount.toString(), true]);
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, minAmountOut.toString()]);

    const encodedV4Actions = v4Planner.finalize();
    routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);

    const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);
    const deadline = Math.floor(Date.now() / 1000) + 3600;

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

    // Get MINI balance after swap
    const miniContract = new ethers.Contract(BUYBACK_CONFIG.miniToken, ERC20_ABI, provider);
    const miniBalance = await miniContract.balanceOf(walletAddress);

    console.log("[Buyback] Swap successful, MINI received:", ethers.utils.formatEther(miniBalance));

    return {
      success: true,
      txHash: tx.hash,
      miniReceived: ethers.utils.formatEther(miniBalance),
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
    const provider = new ethers.providers.JsonRpcProvider(BUYBACK_CONFIG.rpcUrl);
    const signer = new ethers.Wallet(BUYBACK_CONFIG.buybackPrivateKey!, provider);

    // Get WETH balance
    const wethBalance = await getWethBalance(provider);
    const wethBalanceFormatted = ethers.utils.formatEther(wethBalance);
    console.log("[Buyback] WETH balance:", wethBalanceFormatted);

    if (wethBalance.eq(0)) {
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
