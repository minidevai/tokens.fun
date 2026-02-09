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

// Estimated dynamic fee for Clanker pools (5% = 50000 in hundredths of bips)
// Dynamic fees can range from 0.25% to 30%, we use 5% as conservative estimate
const ESTIMATED_DYNAMIC_FEE = 50000;

// Zero address for hooks
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// Clanker hook addresses on Base
// Our ClankerV4 hooks (new contracts)
const CLANKER_V4_HOOKS = [
  "0x7deBE6943ACEFE85c4EE81Aadd736466e07528cC", // ClankerV4 HookDynamicFeeV2 (our default)
  "0x1f6C7744a0B0393db8E96D3aaA023146828028cC", // ClankerV4 HookStaticFeeV2
  "0xab29E4cb49980a6aC152515bb69470e0dEDC68cC", // ClankerV4 HookDynamicFee
  "0x73E74c090446ad7c9745EBa3c26F3E1a9680E8CC", // ClankerV4 HookStaticFee
];

// Original Clanker hooks (for backward compatibility)
const CLANKER_LEGACY_HOOKS = [
  "0xb429d62f8f3bFFb98CdB9569533eA23bF0Ba28CC", // ClankerHookStaticFeeV2
  "0xd60D6B218116cFd801E28F78d011a203D2b068Cc", // ClankerHookDynamicFeeV2
  "0xDd5EeaFf7BD481AD55Db083062b13a3cdf0A68CC", // ClankerHookStaticFee
  "0x34a45c6B61876d739400Bd71228CbcbD4F53E8cC", // ClankerHookDynamicFee
];

// Combined hooks - try our V4 hooks first, then legacy
const CLANKER_HOOKS = [
  ...CLANKER_V4_HOOKS,
  ...CLANKER_LEGACY_HOOKS,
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
// The quoter expects a single struct parameter: QuoteExactSingleParams
const QUOTER_ABI = [
  {
    inputs: [
      {
        components: [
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
          { name: "exactAmount", type: "uint128" },
          { name: "hookData", type: "bytes" },
        ],
        name: "params",
        type: "tuple",
      },
    ],
    name: "quoteExactInputSingle",
    outputs: [
      { name: "amountOut", type: "uint256" },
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
    
    // Return pool info including hook address from our database if available
    const result: ClankerPoolInfo & { poolHook?: string; isOurToken?: boolean } = {
      poolId,
      lpFee: slot0.lpFee,
      tick: slot0.tick,
      liquidity: liquidity.toString(),
      sqrtPriceX96: slot0.sqrtPriceX96.toString(),
    };
    
    // If this is our token, include the hook address for direct pool key construction
    if (data.isOurToken && data.poolHook) {
      (result as any).poolHook = data.poolHook;
      (result as any).isOurToken = true;
      console.log("Using known hook from database:", data.poolHook);
    }
    
    return result;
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
  // In Uniswap V4, sqrtPriceX96 = sqrt(token1/token0) * 2^96
  // Price of token0 in terms of token1 = (sqrtPriceX96 / 2^96)^2
  // 
  // For zeroForOne (selling token0 for token1):
  //   amountOut = amountIn * price = amountIn * sqrtPriceX96^2 / 2^192
  // 
  // For oneForZero (selling token1 for token0):
  //   amountOut = amountIn / price = amountIn * 2^192 / sqrtPriceX96^2
  //
  // We also need to account for decimal differences between tokens.
  // The sqrtPriceX96 already encodes the raw token amounts, so we need to
  // adjust for decimals: multiply by 10^(decimalsOut - decimalsIn) if needed.
  
  const Q96 = ethers.BigNumber.from(2).pow(96);
  const Q192 = Q96.mul(Q96);
  
  // Use higher precision to avoid overflow/underflow
  // We'll work with the formula and apply decimal adjustment at the end
  
  let amountOut: ethers.BigNumber;
  
  if (zeroForOne) {
    // Selling token0 for token1
    // amountOut = amountIn * sqrtPriceX96^2 / 2^192
    // To avoid overflow, we do: (amountIn * sqrtPriceX96 / 2^96) * sqrtPriceX96 / 2^96
    const intermediate = amountIn.mul(sqrtPriceX96).div(Q96);
    amountOut = intermediate.mul(sqrtPriceX96).div(Q96);
  } else {
    // Selling token1 for token0
    // amountOut = amountIn * 2^192 / sqrtPriceX96^2
    // To avoid overflow, we do: (amountIn * 2^96 / sqrtPriceX96) * 2^96 / sqrtPriceX96
    if (sqrtPriceX96.isZero()) {
      return ethers.BigNumber.from(0);
    }
    const intermediate = amountIn.mul(Q96).div(sqrtPriceX96);
    amountOut = intermediate.mul(Q96).div(sqrtPriceX96);
  }
  
  return amountOut;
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

    // Get pool info from Clanker API (includes hook address for our tokens)
    const poolInfo = poolId ? null : await getPoolInfoFromClanker(clankerToken, provider);
    const actualPoolId = poolId || poolInfo?.poolId;
    
    if (!actualPoolId) {
      console.error("Could not get pool ID");
      return null;
    }

    console.log("Pool ID:", actualPoolId);
    
    // Check if we have the hook address from our database (for ClankerV4 tokens)
    const knownHook = (poolInfo as any)?.poolHook;
    const isOurToken = (poolInfo as any)?.isOurToken;
    if (knownHook) {
      console.log("Known hook from database:", knownHook);
    }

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
    // Extended tick spacings and fees to cover more pool configurations
    const possibleTickSpacings = [200, 60, 100, 10, 1, 50, 20, 40];
    const possibleEthOptions = [WETH];
    // Extended fees including more common Uniswap V4 fee tiers
    const possibleFees = [DYNAMIC_FEE_FLAG, 3000, 10000, 500, 100, 1000, 5000, 2500];
    const nonEthToken = clankerToken;
    
    let discoveredPoolKey: any = null;
    
    // Check if the pool ID looks valid (should be 66 chars including 0x for a keccak256 hash)
    if (actualPoolId.length !== 66) {
      console.warn("Pool ID appears invalid (not a keccak256 hash):", actualPoolId);
      console.log("Attempting to compute pool ID from token addresses...");
    }
    
    // If we have a known hook from our database, try it first
    const hooksToTry = knownHook 
      ? [knownHook, ...CLANKER_HOOKS.filter(h => h.toLowerCase() !== knownHook.toLowerCase())]
      : CLANKER_HOOKS;
    
    outerLoop:
    for (const ethOption of possibleEthOptions) {
      const testCurrency0 = ethOption.toLowerCase() < nonEthToken.toLowerCase() ? ethOption : nonEthToken;
      const testCurrency1 = ethOption.toLowerCase() < nonEthToken.toLowerCase() ? nonEthToken : ethOption;
      
      for (const testFee of possibleFees) {
        for (const ts of possibleTickSpacings) {
          for (const hook of hooksToTry) {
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

    // If pool ID doesn't match any combination, try using the most common Clanker config
    // Also update actualPoolId to use the computed one for fallback calls
    let effectivePoolId = actualPoolId;
    
    if (!discoveredPoolKey) {
      console.warn("Could not discover pool key for pool ID:", actualPoolId);
      console.log("Trying default Clanker pool configuration...");
      
      // Try default Clanker configuration: dynamic fee, tick spacing 200, with Clanker hook
      const testCurrency0 = WETH.toLowerCase() < nonEthToken.toLowerCase() ? WETH : nonEthToken;
      const testCurrency1 = WETH.toLowerCase() < nonEthToken.toLowerCase() ? nonEthToken : WETH;
      
      // Use the most common Clanker hook (StaticFeeV2)
      discoveredPoolKey = {
        currency0: testCurrency0,
        currency1: testCurrency1,
        fee: DYNAMIC_FEE_FLAG,
        tickSpacing: 200,
        hooks: CLANKER_HOOKS[0], // ClankerHookStaticFeeV2
      };
      
      // Compute the pool ID for this default config - USE THIS for all subsequent calls
      effectivePoolId = ethers.utils.keccak256(
        ethers.utils.defaultAbiCoder.encode(
          ["address", "address", "uint24", "int24", "address"],
          [discoveredPoolKey.currency0, discoveredPoolKey.currency1, discoveredPoolKey.fee, discoveredPoolKey.tickSpacing, discoveredPoolKey.hooks]
        )
      );
      console.log("Using default pool key with computed ID:", effectivePoolId);
      console.log("Default pool key:", discoveredPoolKey);
    }

    // Determine swap direction based on discovered pool key
    const isWethIn = actualTokenIn.toLowerCase() === WETH.toLowerCase();
    const zeroForOne = actualTokenIn.toLowerCase() === discoveredPoolKey.currency0.toLowerCase();

    console.log("Is WETH In:", isWethIn);
    console.log("Zero For One:", zeroForOne);

    // Prepare hook data for Clanker hooks
    // Clanker hooks expect: abi.encode(address referrer, bytes data)
    const isClankerHook = CLANKER_HOOKS.some(
      hook => hook.toLowerCase() === discoveredPoolKey.hooks.toLowerCase() && hook !== ZERO_ADDRESS
    );
    
    // For quoter, we'll try multiple hook data formats
    const hookDataFormats = isClankerHook ? [
      // Try empty first (some hooks don't need data for quotes)
      "0x",
      // Then try the Clanker format with zero referrer
      ethers.utils.defaultAbiCoder.encode(["address", "bytes"], [ethers.constants.AddressZero, "0x"]),
      // Try with just zero bytes
      "0x00",
    ] : ["0x"];
    
    console.log("Is Clanker hook:", isClankerHook, "Hook:", discoveredPoolKey.hooks);

    // Use the V4 Quoter contract for accurate quote
    const quoter = new ethers.Contract(QUOTER, QUOTER_ABI, provider);
    
    let quoterSuccess = false;
    let lastQuoterError: any = null;
    
    for (const hookData of hookDataFormats) {
      try {
        // Build the QuoteExactSingleParams struct
        const quoteParams = {
          poolKey: {
            currency0: discoveredPoolKey.currency0,
            currency1: discoveredPoolKey.currency1,
            fee: discoveredPoolKey.fee,
            tickSpacing: discoveredPoolKey.tickSpacing,
            hooks: discoveredPoolKey.hooks,
          },
          zeroForOne: zeroForOne,
          exactAmount: parsedAmount.toString(), // uint128 as string
          hookData: hookData,
        };
        
        console.log("Trying quoter with hookData:", hookData.substring(0, 20) + "...");
        
        // quoteExactInputSingle uses callStatic to simulate the swap
        const quoteResult = await quoter.callStatic.quoteExactInputSingle(quoteParams);
        
        const amountOutWei = ethers.BigNumber.from(quoteResult.amountOut);
        const amountOut = ethers.utils.formatUnits(amountOutWei, tokenOutDecimals);
      
        console.log("Quoter Result - Amount Out:", amountOut);
        console.log("=== END V4 QUOTE DEBUG ===");

        const isDynamicFeePool = discoveredPoolKey.fee === DYNAMIC_FEE_FLAG;
        return { 
          amountOut, 
          decimals: tokenOutDecimals, 
          poolId: actualPoolId, 
          isDynamicFeePool,
          poolKey: discoveredPoolKey 
        };
      } catch (quoterError: any) {
        // Store error and try next hook data format
        lastQuoterError = quoterError;
        console.log("Quoter failed with this hookData, trying next...");
        continue;
      }
    }
    
    // All quoter attempts failed, use fallback
    console.warn("All quoter attempts failed, using fallback:", lastQuoterError?.message);
    
    // Fallback: Use manual calculation from pool state
    console.log("Falling back to manual calculation...");
    console.log("Using effective pool ID for fallback:", effectivePoolId);
    
    const stateView = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
    const [slot0, liquidity] = await Promise.all([
      stateView.getSlot0(effectivePoolId),
      stateView.getLiquidity(effectivePoolId),
    ]);
    
    const sqrtPriceX96 = ethers.BigNumber.from(slot0.sqrtPriceX96);
    const poolLiquidity = ethers.BigNumber.from(liquidity);
    console.log("Fallback - sqrtPriceX96:", sqrtPriceX96.toString());
    console.log("Fallback - liquidity:", poolLiquidity.toString());
    console.log("Fallback - parsedAmount:", parsedAmount.toString());
    console.log("Fallback - zeroForOne:", zeroForOne);
    console.log("Fallback - decimalsIn:", tokenInDecimals, "decimalsOut:", tokenOutDecimals);
    
    const amountOutRaw = calculateQuoteFromPoolState(
      sqrtPriceX96,
      parsedAmount,
      zeroForOne,
      tokenInDecimals,
      tokenOutDecimals
    );
    console.log("Fallback - amountOutRaw:", amountOutRaw.toString());

    // Apply fee estimate based on pool type
    // For Clanker dynamic fee pools, the actual fee is stored in lpFee from slot0
    // lpFee is in hundredths of a bip (1 = 0.0001%), so 10000 = 1%
    const isDynamicFeePool = discoveredPoolKey.fee === DYNAMIC_FEE_FLAG;
    // Use actual lpFee from pool state, fallback to 1% for dynamic pools
    const actualLpFee = slot0.lpFee || 0;
    const effectiveFee = isDynamicFeePool ? (actualLpFee > 0 ? actualLpFee : 10000) : (actualLpFee || 3000);
    console.log("Fallback - actualLpFee from pool:", actualLpFee, "effectiveFee:", effectiveFee);
    
    const feeMultiplier = 1000000 - effectiveFee;
    const amountOutAfterFee = amountOutRaw.mul(feeMultiplier).div(1000000);
    console.log("Fallback - amountOutAfterFee:", amountOutAfterFee.toString());

    const amountOut = ethers.utils.formatUnits(amountOutAfterFee, tokenOutDecimals);
    
    console.log("Manual Quote - Amount Out:", amountOut);
    console.log("=== END V4 QUOTE DEBUG ===");

    return { 
      amountOut, 
      decimals: tokenOutDecimals, 
      poolId: effectivePoolId, 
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

    // Check we're on Base
    const network = await provider.getNetwork();
    if (network.chainId !== BASE_CHAIN_ID) {
      return { ok: false, reason: "Please switch to Base network" };
    }

    // Check balance before proceeding - use provider from signer
    const isEthInput = tokenInAddress === ethers.constants.AddressZero;
    const amountInWeiCheck = ethers.utils.parseUnits(amountIn, tokenInDecimals);
    
    if (isEthInput) {
      const ethBalance = await provider.getBalance(user);
      console.log("ETH Balance on Base:", ethers.utils.formatEther(ethBalance));
      // Need amount + some gas buffer (~0.0001 ETH for gas on Base - gas is cheap)
      const gasBuffer = ethers.utils.parseEther("0.0001");
      if (ethBalance.lt(amountInWeiCheck.add(gasBuffer))) {
        const balanceEth = ethers.utils.formatEther(ethBalance);
        return { ok: false, reason: `Insufficient ETH balance. You have ${parseFloat(balanceEth).toFixed(6)} ETH but need ${amountIn} ETH plus gas fees.` };
      }
    } else {
      const tokenContract = new ethers.Contract(tokenInAddress, ERC20_ABI, provider);
      const tokenBalance = await tokenContract.balanceOf(user);
      if (tokenBalance.lt(amountInWeiCheck)) {
        const symbol = await tokenContract.symbol();
        const decimals = await tokenContract.decimals();
        const balanceFormatted = ethers.utils.formatUnits(tokenBalance, decimals);
        return { ok: false, reason: `Insufficient ${symbol} balance. You have ${parseFloat(balanceFormatted).toFixed(6)} but need ${amountIn}.` };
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

    // Check if this is a Clanker hook (any of the known Clanker hook addresses)
    const isClankerHook = CLANKER_HOOKS.some(
      hook => hook.toLowerCase() === poolKey.hooks.toLowerCase() && hook !== ZERO_ADDRESS
    );
    
    // For Clanker hooks, we need to encode the hook data properly
    let hookData = "0x";
    if (isClankerHook) {
      hookData = ethers.utils.defaultAbiCoder.encode(
        ["address", "bytes"],
        [ethers.constants.AddressZero, "0x"]
      );
      console.log("Using Clanker hook data for hook:", poolKey.hooks);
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
    
    // Estimate gas first to avoid failures from insufficient gas
    let gasLimit: number;
    try {
      const estimatedGas = await router.estimateGas.execute(
        routePlanner.commands,
        routePlanner.inputs,
        deadline,
        {
          value: isEthIn ? amountInWei : 0,
        }
      );
      // Add 30% buffer to estimated gas
      gasLimit = Math.ceil(estimatedGas.toNumber() * 1.3);
      console.log("Estimated gas:", estimatedGas.toString(), "Using:", gasLimit);
    } catch (estimateError: any) {
      console.warn("Gas estimation failed, using default:", estimateError?.message);
      // Use higher default gas limit for complex swaps
      gasLimit = 800000;
    }
    
    const tx = await router.execute(
      routePlanner.commands,
      routePlanner.inputs,
      deadline,
      {
        value: isEthIn ? amountInWei : 0,
        gasLimit,
      }
    );

    console.log("Transaction sent:", tx.hash);
    console.log("Waiting for confirmation...");
    
    // Wait for transaction to be mined
    const receipt = await tx.wait();
    
    // Check if transaction succeeded
    if (receipt.status === 0) {
      console.error("Transaction reverted!");
      return { 
        ok: false, 
        reason: "Transaction failed: The swap was reverted. This may be due to price movement, insufficient liquidity, or slippage. Please try again." 
      };
    }
    
    console.log("Transaction confirmed!");
    console.log("=== SWAP COMPLETE ===");

    return { ok: true, txHash: tx.hash };

  } catch (error: any) {
    console.error("=== SWAP ERROR ===");
    console.error("Error:", error);
    console.error("Error code:", error?.code);
    console.error("Error data:", error?.data);
    console.error("Error reason:", error?.reason);
    console.error("==================");
    
    // Parse error message for better user feedback
    let errorMessage = "Swap failed";
    const errorStr = error?.message || "";
    const errorData = error?.data || "";
    const errorReason = error?.reason || "";
    
    // Check for specific error types
    if (errorData && typeof errorData === "string") {
      // Clanker hook error 0x8b063d73 (insufficient output/slippage)
      if (errorData.startsWith("0x8b063d73")) {
        errorMessage = "Swap failed: Insufficient output amount. Try increasing your swap amount or slippage tolerance. Minimum recommended: 0.001 ETH.";
      }
    }
    
    // Check for CALL_EXCEPTION (on-chain revert)
    if (error?.code === "CALL_EXCEPTION" || errorStr.includes("CALL_EXCEPTION")) {
      // This means the transaction was submitted but reverted on-chain
      if (errorStr.includes("V4TooLittleReceived") || errorReason.includes("V4TooLittleReceived")) {
        errorMessage = "Swap failed: Price moved too much. Please try again - the quote will refresh automatically.";
      } else if (errorStr.includes("InsufficientBalance") || errorReason.includes("InsufficientBalance")) {
        errorMessage = "Swap failed: Insufficient balance in the pool. Try a smaller amount.";
      } else if (errorStr.includes("execution reverted") || errorReason.includes("execution reverted")) {
        errorMessage = "Swap failed: Transaction reverted. This can happen due to price movement or low liquidity. Please try again.";
      } else {
        errorMessage = "Swap failed: Transaction was rejected by the pool. This may be due to price movement, low liquidity, or pool restrictions. Please try again.";
      }
    }
    
    // Check for user rejection
    if (errorStr.includes("user rejected") || errorStr.includes("User denied") || error?.code === 4001) {
      errorMessage = "Transaction cancelled by user.";
    }
    
    // Check for insufficient funds
    if (errorStr.includes("insufficient funds") || errorStr.includes("Insufficient")) {
      errorMessage = "Insufficient balance to complete this swap.";
    }
    
    // Check for network issues
    if (errorStr.includes("network") || errorStr.includes("timeout") || errorStr.includes("connection")) {
      errorMessage = "Network error. Please check your connection and try again.";
    }
    
    return { 
      ok: false, 
      reason: errorMessage
    };
  }
}
