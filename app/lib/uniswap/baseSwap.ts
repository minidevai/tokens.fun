import { ethers } from "ethers";
import { Actions, V4Planner } from "@uniswap/v4-sdk";
import { CommandType, RoutePlanner } from "@uniswap/universal-router-sdk";

/* -------------------------------------------------------------------------- */
/*                              Base Chain Constants                           */
/* -------------------------------------------------------------------------- */

// Base chain ID
const BASE_CHAIN_ID = 8453;

// Uniswap V4 contracts on Base
const QUOTER = "0x0d5e0f971ed27fbff6c2837bf31316121532048d";
const STATE_VIEW = "0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";
// Universal Router on Base - from https://docs.uniswap.org/contracts/v4/deployments
const UNIVERSAL_ROUTER = "0x6ff5693b99212da76ad316178a184ab56d299b43";
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

// WETH on Base
const WETH = "0x4200000000000000000000000000000000000006";

// Slippage tolerance (2% for normal pools, higher for dynamic fee pools)
const SLIPPAGE_BPS = 200;
const DYNAMIC_FEE_SLIPPAGE_BPS = 1000; // 10% for dynamic fee pools

// Estimated dynamic fee for Clanker pools (1% = 10000 in hundredths of bips)
// Most Clanker pools use around 1% fee, we use 1% as typical estimate
const ESTIMATED_DYNAMIC_FEE = 10000;

// Zero address for hooks
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// Clanker hook addresses on Base (from https://clanker.gitbook.io/clanker-documentation/references/deployed-contracts)
const CLANKER_HOOKS = [
  "0xb429d62f8f3bFFb98CdB9569533eA23bF0Ba28CC", // ClankerHookStaticFeeV2 (most common for new pools)
  "0xd60D6B218116cFd801E28F78d011a203D2b068Cc", // ClankerHookDynamicFeeV2
  "0xDd5EeaFf7BD481AD55Db083062b13a3cdf0A68CC", // ClankerHookStaticFee
  "0x34a45c6B61876d739400Bd71228CbcbD4F53E8cC", // ClankerHookDynamicFee
  ZERO_ADDRESS, // Also try zero address as fallback
];

// Dynamic fee flag for Uniswap V4 pools
const DYNAMIC_FEE_FLAG = 0x800000;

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

const PERMIT2_ABI = [
  "function approve(address token, address spender, uint160 amount, uint48 expiration) external",
  "function allowance(address owner, address token, address spender) external view returns (uint160 amount, uint48 expiration, uint48 nonce)",
];

// V4 Quoter ABI for getting accurate quotes
const QUOTER_ABI = [
  {
    inputs: [
      {
        components: [
          { name: "currency0", type: "address" },
          { name: "currency1", type: "address" },
          { name: "fee", type: "uint24" },
          { name: "tickSpacing", type: "int24" },
          { name: "hooks", type: "address" },
        ],
        name: "poolKey",
        type: "tuple",
      },
      { name: "zeroForOne", type: "bool" },
      { name: "exactAmount", type: "int128" },
      { name: "hookData", type: "bytes" },
    ],
    name: "quoteExactInputSingle",
    outputs: [
      { name: "amountOut", type: "int128" },
      { name: "gasEstimate", type: "uint256" },
    ],
    stateMutability: "nonpayable",
    type: "function",
  },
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
): Promise<{ amountOut: string; decimals: number; poolId: string; isDynamicFeePool?: boolean; poolKey?: any } | null> {
  try {
    if (!amountIn || Number(amountIn) <= 0) return null;

    console.log("=== V4 QUOTE DEBUG ===");
    console.log("Token In:", tokenInAddress);
    console.log("Token Out:", tokenOutAddress);
    console.log("Amount In:", amountIn);
    console.log("Pool ID provided:", poolId);

    // If selling ETH, use WETH address for pool lookup
    const actualTokenIn = tokenInAddress === ethers.constants.AddressZero ? WETH : tokenInAddress;
    const actualTokenOut = tokenOutAddress === ethers.constants.AddressZero ? WETH : tokenOutAddress;

    // Determine which token is the Clanker token (not WETH)
    const clankerToken = actualTokenIn.toLowerCase() === WETH.toLowerCase() 
      ? actualTokenOut 
      : actualTokenIn;

    // Get pool info from Clanker API
    const poolInfo = poolId ? null : await getPoolInfoFromClanker(clankerToken, provider);
    const actualPoolId = poolId || poolInfo?.poolId;
    
    if (!actualPoolId) {
      console.error("Could not get pool ID");
      return null;
    }

    console.log("Pool ID:", actualPoolId);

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

    // Discover the pool key by trying combinations
    const possibleTickSpacings = [200, 60, 100, 10, 1];
    const possibleEthOptions = [WETH];
    const possibleFees = [DYNAMIC_FEE_FLAG, 3000, 10000, 500, 100];
    const nonEthToken = clankerToken;
    
    let discoveredPoolKey: any = null;
    
    outerLoop:
    for (const ethOption of possibleEthOptions) {
      const testCurrency0 = ethOption.toLowerCase() < nonEthToken.toLowerCase() ? ethOption : nonEthToken;
      const testCurrency1 = ethOption.toLowerCase() < nonEthToken.toLowerCase() ? nonEthToken : ethOption;
      
      for (const testFee of possibleFees) {
        for (const ts of possibleTickSpacings) {
          for (const hook of CLANKER_HOOKS) {
            const computedPoolId = ethers.utils.keccak256(
              ethers.utils.defaultAbiCoder.encode(
                ["address", "address", "uint24", "int24", "address"],
                [testCurrency0, testCurrency1, testFee, ts, hook]
              )
            );
            if (computedPoolId.toLowerCase() === actualPoolId.toLowerCase()) {
              discoveredPoolKey = {
                currency0: testCurrency0,
                currency1: testCurrency1,
                fee: testFee,
                tickSpacing: ts,
                hooks: hook,
              };
              console.log("Discovered pool key:", discoveredPoolKey);
              break outerLoop;
            }
          }
        }
      }
    }

    if (!discoveredPoolKey) {
      console.error("Could not discover pool key for pool ID:", actualPoolId);
      return null;
    }

    // Determine swap direction based on discovered pool key
    const isWethIn = actualTokenIn.toLowerCase() === WETH.toLowerCase();
    const zeroForOne = actualTokenIn.toLowerCase() === discoveredPoolKey.currency0.toLowerCase();

    console.log("Is WETH In:", isWethIn);
    console.log("Zero For One:", zeroForOne);

    // Build hook data - try different formats for different Clanker hooks
    const DYNAMIC_FEE_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
    const STATIC_FEE_HOOK_V2 = "0xb429d62f8f3bFFb98CdB9569533eA23bF0Ba28CC";
    
    let hookData = "0x";
    const hookAddress = discoveredPoolKey.hooks.toLowerCase();
    
    // Some hooks require specific data format
    if (hookAddress === DYNAMIC_FEE_HOOK.toLowerCase() || 
        hookAddress === STATIC_FEE_HOOK_V2.toLowerCase()) {
      // Clanker hooks use (address referrer, bytes extra) format
      hookData = ethers.utils.defaultAbiCoder.encode(
        ["address", "bytes"],
        [ethers.constants.AddressZero, "0x"]
      );
    }

    // Use the V4 Quoter contract for accurate quote
    const quoter = new ethers.Contract(QUOTER, QUOTER_ABI, provider);
    const isDynamicFeePool = discoveredPoolKey.fee === DYNAMIC_FEE_FLAG;
    
    // Try quoter with hook data first, then without
    const hookDataOptions = [hookData, "0x"];
    let quoterSuccess = false;
    let amountOutFromQuoter = "";
    
    for (const hd of hookDataOptions) {
      try {
        console.log("Trying quoter with hookData:", hd === "0x" ? "empty" : "encoded");
        const quoteResult = await quoter.callStatic.quoteExactInputSingle(
          discoveredPoolKey,
          zeroForOne,
          parsedAmount,
          hd
        );
        
        const amountOutWei = ethers.BigNumber.from(quoteResult.amountOut).abs();
        amountOutFromQuoter = ethers.utils.formatUnits(amountOutWei, tokenOutDecimals);
        quoterSuccess = true;
        
        console.log("Quoter Result - Amount Out:", amountOutFromQuoter);
        break;
      } catch (quoterError: any) {
        console.log("Quoter attempt failed:", quoterError?.message?.slice(0, 100));
        continue;
      }
    }
    
    if (quoterSuccess) {
      console.log("=== END V4 QUOTE DEBUG ===");
      return { 
        amountOut: amountOutFromQuoter, 
        decimals: tokenOutDecimals, 
        poolId: actualPoolId, 
        isDynamicFeePool,
        poolKey: discoveredPoolKey 
      };
    }
    
    // Fallback 1: Try to get price from DexScreener for more accurate estimation
    console.log("Falling back to DexScreener price estimation...");
    
    try {
      const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${clankerToken}`);
      if (dexRes.ok) {
        const dexData = await dexRes.json();
        const pair = dexData.pairs?.[0];
        
        if (pair?.priceUsd && pair?.priceNative) {
          // priceNative is the token price in ETH
          const priceInEth = parseFloat(pair.priceNative);
          const amountInNum = parseFloat(amountIn);
          
          let estimatedOut: number;
          if (isWethIn) {
            // Buying tokens with ETH: output = input / priceInEth
            estimatedOut = amountInNum / priceInEth;
          } else {
            // Selling tokens for ETH: output = input * priceInEth
            estimatedOut = amountInNum * priceInEth;
          }
          
          // Apply estimated fee (1% for static, 1-2% for dynamic)
          const feePercent = isDynamicFeePool ? 0.02 : 0.01;
          estimatedOut = estimatedOut * (1 - feePercent);
          
          // Apply estimated price impact based on amount (rough estimate)
          // Larger trades have more price impact
          const estimatedImpact = Math.min(amountInNum * 0.001, 0.05); // Max 5% impact estimate
          estimatedOut = estimatedOut * (1 - estimatedImpact);
          
          const amountOut = estimatedOut.toFixed(tokenOutDecimals === 18 ? 8 : 2);
          
          console.log("DexScreener Quote - Price in ETH:", priceInEth);
          console.log("DexScreener Quote - Amount Out:", amountOut);
          console.log("=== END V4 QUOTE DEBUG ===");
          
          return { 
            amountOut, 
            decimals: tokenOutDecimals, 
            poolId: actualPoolId, 
            isDynamicFeePool,
            poolKey: discoveredPoolKey 
          };
        }
      }
    } catch (dexError) {
      console.log("DexScreener fallback failed:", dexError);
    }
    
    // Fallback 2: Use on-chain pool state with better fee estimation
    console.log("Falling back to pool state calculation...");
    
    const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
    const slot0 = await stateView.getSlot0(actualPoolId);
    
    const sqrtPriceX96 = ethers.BigNumber.from(slot0.sqrtPriceX96);
    const amountOutRaw = calculateQuoteFromPoolState(
      sqrtPriceX96,
      parsedAmount,
      zeroForOne,
      tokenInDecimals,
      tokenOutDecimals
    );

    // Apply realistic fee estimate based on pool type
    // Dynamic fee pools: typically 1-2%, use 2% to be slightly conservative
    // Static fee pools: use the actual lpFee from slot0
    const lpFeeFromPool = slot0.lpFee || 0;
    const effectiveFee = isDynamicFeePool ? 20000 : (lpFeeFromPool || 10000); // 2% for dynamic, or actual
    const feeMultiplier = 1000000 - effectiveFee;
    const amountOutAfterFee = amountOutRaw.mul(feeMultiplier).div(1000000);

    const amountOut = ethers.utils.formatUnits(amountOutAfterFee, tokenOutDecimals);
    
    console.log("Pool State Quote - Raw Amount:", ethers.utils.formatUnits(amountOutRaw, tokenOutDecimals));
    console.log("Pool State Quote - After Fee:", amountOut);
    console.log("Effective Fee (hundredths of bp):", effectiveFee);
    console.log("=== END V4 QUOTE DEBUG ===");

    return { 
      amountOut, 
      decimals: tokenOutDecimals, 
      poolId: actualPoolId, 
      isDynamicFeePool,
      poolKey: discoveredPoolKey 
    };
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

    console.log("=== EXECUTING SWAP ===");
    console.log("User:", user);
    console.log("Token In:", tokenInAddress);
    console.log("Token Out:", tokenOutAddress);
    console.log("Amount In:", amountIn);

    // Validate input amount
    const amountNum = parseFloat(amountIn);
    if (isNaN(amountNum) || !isFinite(amountNum) || amountNum <= 0) {
      return { ok: false, reason: "Invalid amount. Please enter a valid positive number." };
    }

    // Check for dust amounts (amounts too small to swap)
    if (amountNum < 0.000001) {
      return { ok: false, reason: "Amount too small. Please enter a larger amount." };
    }

    // Check we're on Base
    const network = await provider.getNetwork();
    if (network.chainId !== BASE_CHAIN_ID) {
      return { ok: false, reason: "Please switch to Base network" };
    }

    // Check balance before proceeding - use dedicated Base RPC for accurate balance
    const isEthInput = tokenInAddress === ethers.constants.AddressZero;
    const amountInWeiCheck = ethers.utils.parseUnits(amountIn, tokenInDecimals);
    
    // Use a dedicated Base RPC provider for balance check to ensure accuracy
    const baseProvider = new ethers.providers.JsonRpcProvider("https://mainnet.base.org");
    
    if (isEthInput) {
      const ethBalance = await baseProvider.getBalance(user);
      console.log("ETH Balance on Base:", ethers.utils.formatEther(ethBalance));
      // Need amount + some gas buffer (~0.0001 ETH for gas on Base - gas is cheap)
      const gasBuffer = ethers.utils.parseEther("0.0001");
      if (ethBalance.lt(amountInWeiCheck.add(gasBuffer))) {
        const balanceEth = ethers.utils.formatEther(ethBalance);
        return { ok: false, reason: `Insufficient ETH balance. You have ${parseFloat(balanceEth).toFixed(6)} ETH but need ${amountIn} ETH plus gas fees.` };
      }
    } else {
      const tokenContract = new ethers.Contract(tokenInAddress, ERC20_ABI, baseProvider);
      const tokenBalance = await tokenContract.balanceOf(user);
      if (tokenBalance.lt(amountInWeiCheck)) {
        const symbol = await tokenContract.symbol();
        const decimals = await tokenContract.decimals();
        const balanceFormatted = ethers.utils.formatUnits(tokenBalance, decimals);
        return { ok: false, reason: `Insufficient ${symbol} balance. You have ${parseFloat(balanceFormatted).toFixed(6)} but need ${amountIn}.` };
      }
      
      // When selling tokens, also check user has enough ETH for gas
      const ethBalance = await baseProvider.getBalance(user);
      const minGasRequired = ethers.utils.parseEther("0.0001");
      if (ethBalance.lt(minGasRequired)) {
        return { ok: false, reason: "Insufficient ETH for gas fees. You need at least 0.0001 ETH for transaction gas." };
      }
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

    console.log("Quote received:", quote.amountOut, "tokens");
    console.log("Is Dynamic Fee Pool:", quote.isDynamicFeePool);

    // Parse amounts
    const amountInWei = ethers.utils.parseUnits(amountIn, tokenInDecimals);
    const amountOutWei = ethers.utils.parseUnits(quote.amountOut, quote.decimals);
    
    // For dynamic fee pools, the manual quote is unreliable
    // Set minAmountOut to 0 to let the swap execute - user accepts market price
    // For static fee pools, use normal slippage
    let minAmountOut: ethers.BigNumber;
    if (quote.isDynamicFeePool) {
      // Dynamic fee pools: accept any output (user will see actual output in wallet)
      minAmountOut = ethers.BigNumber.from(0);
      console.log("Dynamic fee pool detected - using minAmountOut=0 (market order)");
    } else {
      const slippageBps = SLIPPAGE_BPS;
      minAmountOut = amountOutWei.mul(10000 - slippageBps).div(10000);
    }

    console.log("Amount In (wei):", amountInWei.toString());
    console.log("Expected Out (wei):", amountOutWei.toString());
    console.log("Min Amount Out (wei):", minAmountOut.toString());

    // If selling ETH, we send value directly
    const isEthIn = tokenInAddress === ethers.constants.AddressZero;
    
    // Use actual addresses for WETH
    const actualTokenIn = isEthIn ? WETH : tokenInAddress;
    const actualTokenOut = tokenOutAddress === ethers.constants.AddressZero ? WETH : tokenOutAddress;

    // Use pool key from quote if available
    if (!quote.poolKey) {
      return { ok: false, reason: "Could not determine pool parameters." };
    }

    const poolKey = quote.poolKey;
    console.log("Using pool key from quote:", poolKey);

    // Determine swap direction based on pool key
    const finalZeroForOne = actualTokenIn.toLowerCase() === poolKey.currency0.toLowerCase();

    // If not ETH, need to handle Permit2 approvals
    if (!isEthIn) {
      // First approve Permit2 to spend tokens
      const tokenContract = new ethers.Contract(actualTokenIn, ERC20_ABI, signer);
      const permit2Allowance = await tokenContract.allowance(user, PERMIT2_ADDRESS);
      
      if (permit2Allowance.lt(amountInWei)) {
        console.log("Approving Permit2...");
        const approveTx = await tokenContract.approve(PERMIT2_ADDRESS, ethers.constants.MaxUint256);
        await approveTx.wait();
        console.log("Permit2 approval confirmed");
      }

      // Then approve Universal Router on Permit2
      const permit2Contract = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI, signer);
      const [currentAllowance] = await permit2Contract.allowance(user, actualTokenIn, UNIVERSAL_ROUTER);
      
      if (ethers.BigNumber.from(currentAllowance).lt(amountInWei)) {
        console.log("Approving Universal Router on Permit2...");
        const approvalDeadline = Math.floor(Date.now() / 1000) + 86400 * 30; // 30 days
        const approveTx = await permit2Contract.approve(
          actualTokenIn,
          UNIVERSAL_ROUTER,
          ethers.BigNumber.from(2).pow(160).sub(1), // MAX_UINT160
          approvalDeadline
        );
        await approveTx.wait();
        console.log("Universal Router approval on Permit2 confirmed");
      }
    }

    // Set deadline (1 hour from now)
    const deadline = Math.floor(Date.now() / 1000) + 3600;

    console.log("Final zeroForOne:", finalZeroForOne);

    // Use the SDK to properly encode the swap
    const v4Planner = new V4Planner();
    const routePlanner = new RoutePlanner();

    // Check if this is a Clanker hook (known Clanker hook address)
    const CLANKER_HOOK_ADDRESS = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
    const isClankerHook = poolKey.hooks.toLowerCase() === CLANKER_HOOK_ADDRESS.toLowerCase();
    
    // For Clanker hooks, we need to encode the hook data properly
    let hookData = "0x";
    if (isClankerHook) {
      hookData = ethers.utils.defaultAbiCoder.encode(
        ["address", "bytes"],
        [ethers.constants.AddressZero, "0x"]
      );
      console.log("Using Clanker hook data:", hookData);
    }

    // Build the swap config object using pool key from quote
    const swapConfig = {
      poolKey: {
        currency0: poolKey.currency0,
        currency1: poolKey.currency1,
        fee: poolKey.fee,
        tickSpacing: poolKey.tickSpacing,
        hooks: poolKey.hooks,
      },
      zeroForOne: finalZeroForOne,
      amountIn: amountInWei.toString(),
      amountOutMinimum: minAmountOut.toString(),
      hookData: hookData,
    };

    console.log("Swap config:", JSON.stringify(swapConfig, null, 2));

    // Add actions using the SDK
    v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [swapConfig]);
    
    // Determine the input and output currencies for settlement
    const inputCurrency = finalZeroForOne ? poolKey.currency0 : poolKey.currency1;
    const outputCurrency = finalZeroForOne ? poolKey.currency1 : poolKey.currency0;
    
    // Check if output is ETH (need to unwrap WETH)
    const isEthOut = tokenOutAddress === ethers.constants.AddressZero;
    
    // Universal Router constants - define early for use in V4 planner
    const ADDRESS_THIS = "0x0000000000000000000000000000000000000002"; // Router's ADDRESS_THIS
    const MSG_SENDER = "0x0000000000000000000000000000000000000001"; // MSG_SENDER constant
    
    // SETTLE params: (Currency currency, uint256 amount, bool payerIsUser)
    // For native ETH input: payerIsUser=false (router pays from wrapped WETH)
    // For ERC20 input: payerIsUser=true (user pays via Permit2)
    v4Planner.addAction(Actions.SETTLE, [
      inputCurrency,
      amountInWei.toString(),
      !isEthIn, // payerIsUser: false for ETH, true for ERC20
    ]);
    
    // For ETH output: use TAKE with ADDRESS_THIS (router) as recipient, then UNWRAP_WETH
    // For token output: use TAKE_ALL to send directly to user
    if (isEthOut) {
      // TAKE params: (Currency currency, address recipient, uint256 amount)
      // Use 0 for amount to take the full delta (all available)
      v4Planner.addAction(Actions.TAKE, [
        outputCurrency,
        ADDRESS_THIS, // Router receives WETH
        0, // FULL_DELTA_AMOUNT - take all available
      ]);
    } else {
      v4Planner.addAction(Actions.TAKE_ALL, [
        outputCurrency,
        minAmountOut.toString(),
      ]);
    }

    // Finalize the V4 planner to get encoded actions
    const encodedV4Actions = v4Planner.finalize();
    
    // For native ETH input, we need to WRAP_ETH first before V4_SWAP
    // WRAP_ETH params: (address recipient, uint256 amount)
    if (isEthIn) {
      routePlanner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, amountInWei.toString()]);
    }
    
    // Add the V4_SWAP command
    routePlanner.addCommand(CommandType.V4_SWAP, [encodedV4Actions]);
    
    // For native ETH output, unwrap WETH to ETH and send to user
    // UNWRAP_WETH params: (address recipient, uint256 amountMinimum)
    if (isEthOut) {
      routePlanner.addCommand(CommandType.UNWRAP_WETH, [MSG_SENDER, minAmountOut.toString()]);
    }

    console.log("Route commands:", routePlanner.commands);
    console.log("Route inputs:", routePlanner.inputs);

    // Create Universal Router contract
    const router = new ethers.Contract(UNIVERSAL_ROUTER, UNIVERSAL_ROUTER_ABI, signer);

    // Execute swap
    console.log("Sending transaction...");
    const tx = await router.execute(
      routePlanner.commands,
      routePlanner.inputs,
      deadline,
      {
        value: isEthIn ? amountInWei : 0,
        gasLimit: 500000,
      }
    );

    console.log("Transaction sent:", tx.hash);
    
    // Return immediately with txHash so UI can play sound right away
    // Don't wait for confirmation here
    const txHash = tx.hash;
    
    // Wait for confirmation in background
    tx.wait().then(() => {
      console.log("Transaction confirmed!");
      console.log("=== SWAP COMPLETE ===");
    }).catch((err: any) => {
      console.error("Transaction failed:", err);
    });

    return { ok: true, txHash };

  } catch (error: any) {
    console.error("=== SWAP ERROR ===");
    console.error("Error:", error);
    console.error("Full error:", error);
    console.error("==================");
    
    // Decode Clanker hook errors
    let errorMessage = error?.message || "Swap failed";
    if (error?.data && typeof error.data === "string") {
      // Check for Clanker hook error 0x8b063d73 (insufficient output/slippage)
      if (error.data.startsWith("0x8b063d73")) {
        errorMessage = "Swap failed: Insufficient output amount. Try increasing your swap amount or slippage tolerance. Minimum recommended: 0.001 ETH.";
      }
    }
    
    return { 
      ok: false, 
      reason: errorMessage
    };
  }
}
