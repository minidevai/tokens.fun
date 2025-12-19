import { ethers } from "ethers";

/* -------------------------------------------------------------------------- */
/*                              Base Chain Constants                           */
/* -------------------------------------------------------------------------- */

// Base chain ID
const BASE_CHAIN_ID = 8453;

// Uniswap V4 contracts on Base
const QUOTER = "0x0d5e0f971ed27fbff6c2837bf31316121532048d";
const STATE_VIEW = "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";

// WETH on Base
const WETH = "0x4200000000000000000000000000000000000006";

// Slippage tolerance (2%)
const SLIPPAGE_BPS = 200;

/* -------------------------------------------------------------------------- */
/*                                   ABIs                                      */
/* -------------------------------------------------------------------------- */

const STATE_VIEW_ABI = [
  "function getSlot0(bytes32 poolId) external view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) external view returns (uint128)",
];

const ERC20_ABI = [
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

/* -------------------------------------------------------------------------- */
/*                                   Types                                     */
/* -------------------------------------------------------------------------- */

export type SwapResult =
  | { ok: true; txHash: string }
  | { ok: false; reason: string };

/* -------------------------------------------------------------------------- */
/*                          Fetch Pool Info from Clanker                       */
/* -------------------------------------------------------------------------- */

interface ClankerPoolInfo {
  poolId: string;
  lpFee: number;
  tick: number;
  liquidity: string;
  sqrtPriceX96: string;
}

async function getPoolInfoFromClanker(
  tokenAddress: string,
  provider: ethers.providers.Provider
): Promise<ClankerPoolInfo | null> {
  try {
    // Fetch token info from our API route (avoids CORS)
    const response = await fetch(
      `/api/pool-info?token=${tokenAddress}`
    );
    
    if (!response.ok) {
      console.error("Failed to fetch pool info from API");
      return null;
    }
    
    const data = await response.json();
    
    if (!data.poolAddress) {
      console.error("No pool address found for token");
      return null;
    }
    
    // The pool_address from Clanker is the V4 pool ID
    const poolId = data.poolAddress;
    
    // Verify pool exists and get current state using provided provider
    const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
    
    const slot0 = await stateView.getSlot0(poolId);
    const liquidity = await stateView.getLiquidity(poolId);
    
    if (slot0.sqrtPriceX96.eq(0)) {
      console.error("Pool not initialized");
      return null;
    }
    
    return {
      poolId,
      lpFee: slot0.lpFee,
      tick: slot0.tick,
      liquidity: liquidity.toString(),
      sqrtPriceX96: slot0.sqrtPriceX96.toString(),
    };
  } catch (error) {
    console.error("Error fetching pool info:", error);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*                          Calculate Quote from Pool State                    */
/* -------------------------------------------------------------------------- */

function calculateQuoteFromPoolState(
  sqrtPriceX96: ethers.BigNumber,
  amountIn: ethers.BigNumber,
  zeroForOne: boolean,
  decimalsIn: number,
  decimalsOut: number
): ethers.BigNumber {
  // Price = (sqrtPriceX96 / 2^96)^2
  // For token0 -> token1: amountOut = amountIn * price
  // For token1 -> token0: amountOut = amountIn / price
  
  const Q96 = ethers.BigNumber.from(2).pow(96);
  
  // Calculate price with high precision
  // price = sqrtPriceX96^2 / 2^192
  const sqrtPrice = sqrtPriceX96;
  
  if (zeroForOne) {
    // Selling token0 (WETH) for token1 (token)
    // amountOut = amountIn * sqrtPrice^2 / 2^192
    const numerator = amountIn.mul(sqrtPrice).mul(sqrtPrice);
    const denominator = Q96.mul(Q96);
    return numerator.div(denominator);
  } else {
    // Selling token1 (token) for token0 (WETH)
    // amountOut = amountIn * 2^192 / sqrtPrice^2
    const numerator = amountIn.mul(Q96).mul(Q96);
    const denominator = sqrtPrice.mul(sqrtPrice);
    return numerator.div(denominator);
  }
}

/* -------------------------------------------------------------------------- */
/*                               Get Quote                                     */
/* -------------------------------------------------------------------------- */

export async function getBaseQuote(
  provider: ethers.providers.Provider,
  tokenInAddress: string,
  tokenOutAddress: string,
  amountIn: string,
  tokenInDecimals: number = 18,
  poolId?: string
): Promise<{ amountOut: string; decimals: number; poolId: string } | null> {
  try {
    if (!amountIn || Number(amountIn) <= 0) return null;

    console.log("=== V4 QUOTE DEBUG ===");
    console.log("Token In:", tokenInAddress);
    console.log("Token Out:", tokenOutAddress);
    console.log("Amount In:", amountIn);
    console.log("Pool ID provided:", poolId);

    // If selling ETH, use WETH address
    const actualTokenIn = tokenInAddress === ethers.constants.AddressZero ? WETH : tokenInAddress;
    const actualTokenOut = tokenOutAddress === ethers.constants.AddressZero ? WETH : tokenOutAddress;

    // Determine which token is the Clanker token (not WETH)
    const clankerToken = actualTokenIn.toLowerCase() === WETH.toLowerCase() 
      ? actualTokenOut 
      : actualTokenIn;

    // Get pool info from Clanker API if not provided
    let poolInfo: ClankerPoolInfo | null = null;
    
    if (poolId) {
      // Use provided pool ID
      const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
      const slot0 = await stateView.getSlot0(poolId);
      const liquidity = await stateView.getLiquidity(poolId);
      
      if (slot0.sqrtPriceX96.gt(0)) {
        poolInfo = {
          poolId,
          lpFee: slot0.lpFee,
          tick: slot0.tick,
          liquidity: liquidity.toString(),
          sqrtPriceX96: slot0.sqrtPriceX96.toString(),
        };
      }
    } else {
      poolInfo = await getPoolInfoFromClanker(clankerToken, provider);
    }
    
    if (!poolInfo) {
      console.error("Could not get pool info");
      return null;
    }

    console.log("Pool Info:", poolInfo);

    const parsedAmount = ethers.utils.parseUnits(amountIn, tokenInDecimals);

    // Get output token decimals
    let tokenOutDecimals = 18;
    if (tokenOutAddress !== ethers.constants.AddressZero) {
      try {
        const tokenContract = new ethers.Contract(actualTokenOut, ERC20_ABI, provider);
        tokenOutDecimals = await tokenContract.decimals();
      } catch {
        tokenOutDecimals = 18;
      }
    }

    // Determine swap direction
    // In Clanker pools, the ordering depends on address comparison
    const isWethIn = actualTokenIn.toLowerCase() === WETH.toLowerCase();
    const zeroForOne = actualTokenIn.toLowerCase() < actualTokenOut.toLowerCase();

    console.log("Is WETH In:", isWethIn);
    console.log("Zero For One:", zeroForOne);

    // Calculate quote from pool state
    const sqrtPriceX96 = ethers.BigNumber.from(poolInfo.sqrtPriceX96);
    const amountOutRaw = calculateQuoteFromPoolState(
      sqrtPriceX96,
      parsedAmount,
      zeroForOne,
      tokenInDecimals,
      tokenOutDecimals
    );

    // Apply fee (lpFee is in hundredths of a bip, so divide by 1000000)
    const feeMultiplier = 1000000 - poolInfo.lpFee;
    const amountOutAfterFee = amountOutRaw.mul(feeMultiplier).div(1000000);

    const amountOut = ethers.utils.formatUnits(amountOutAfterFee, tokenOutDecimals);
    
    console.log("Amount Out (before fee):", ethers.utils.formatUnits(amountOutRaw, tokenOutDecimals));
    console.log("Amount Out (after fee):", amountOut);
    console.log("=== END V4 QUOTE DEBUG ===");

    return { amountOut, decimals: tokenOutDecimals, poolId: poolInfo.poolId };
  } catch (error: any) {
    console.error("=== V4 QUOTE ERROR ===");
    console.error("Error:", error?.message);
    console.error("===================");
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*                               Execute Swap                                  */
/* -------------------------------------------------------------------------- */

export async function executeBaseSwap(
  signer: ethers.Signer,
  tokenInAddress: string,
  tokenOutAddress: string,
  amountIn: string,
  tokenInDecimals: number = 18,
  poolId?: string
): Promise<SwapResult> {
  try {
    const provider = signer.provider!;
    const user = await signer.getAddress();

    // Check we're on Base
    const network = await provider.getNetwork();
    if (network.chainId !== BASE_CHAIN_ID) {
      return { ok: false, reason: "Please switch to Base network" };
    }

    // Get quote first (this also validates the pool exists)
    const quote = await getBaseQuote(
      provider,
      tokenInAddress,
      tokenOutAddress,
      amountIn,
      tokenInDecimals,
      poolId
    );

    if (!quote) {
      return { ok: false, reason: "Failed to get quote. Pool may not exist or have no liquidity." };
    }

    // For now, we'll use a simple swap via the Universal Router
    // This requires more complex encoding - for MVP, show the quote and link to Uniswap
    return {
      ok: false,
      reason: `Quote: ${quote.amountOut} tokens. Direct swap execution coming soon. Use Uniswap interface for now.`,
    };

  } catch (err: any) {
    console.error("=== SWAP ERROR ===");
    console.error("Error:", err?.message);
    console.error("==================");
    return {
      ok: false,
      reason: err?.reason || err?.message || "Swap failed",
    };
  }
}
