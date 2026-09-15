import { ethers } from "ethers";
import { getChain } from "@/lib/chains/registry";
import { computeMinAmountOut } from "./minAmountOut";
import { routeMatchesTrade } from "./routeMatchesTrade";
import { feeAdjustedMidOut, routeLpFees } from "./feeAdjustedImpact";
import {
  bridgePoolKeyFor,
  buildRoute,
  buildSwapPlan,
  clankerHookData,
  ethUsdcOnRampPoolKey,
  exceedsPriceImpactLimit,
  fallbackGasLimit,
  noReferrerHookData,
  poolIdFromKey,
  priceImpactBps as computePriceImpactBps,
  quoteRouteAtMidPrice,
  MAX_PRICE_IMPACT_BPS,
  NATIVE_CURRENCY,
  type RouteHop,
  type V4PoolKey,
} from "./routePlan";
import { usdcAddressFor } from "@/lib/launch/numeraires";

/* -------------------------------------------------------------------------- */
/*                      Uniswap V4 addresses (per chain)                       */
/* -------------------------------------------------------------------------- */
// Quoter / StateView / Universal Router / WETH are resolved per chain from the
// registry inside each exported function (see `getChain(chainId)`), so swaps work
// on Base and Robinhood alike. Permit2 is the same canonical address everywhere.
const PERMIT2_ADDRESS = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

// Slippage tolerance (2% for normal pools, higher for dynamic fee pools)
const SLIPPAGE_BPS = 200;
const DYNAMIC_FEE_SLIPPAGE_BPS = 1000; // 10% for dynamic fee pools

// Estimated dynamic fee for Clanker pools (5% = 50000 in hundredths of bips)
// Dynamic fees can range from 0.25% to 30%, we use 5% as conservative estimate
const ESTIMATED_DYNAMIC_FEE = 50000;

// Zero address for hooks
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// Pool keys are stored in the DB at deploy time and fetched via /api/pool-info.
// No hook discovery needed — we know the exact pool parameters.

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
  // Multi-hop sibling. v4-periphery IV4Quoter:
  //   struct QuoteExactParams { Currency exactCurrency; PathKey[] path; uint128 exactAmount; }
  //   function quoteExactInput(QuoteExactParams) returns (uint256 amountOut, uint256 gasEstimate)
  // Used when a coin is paired against a non-WETH numeraire and the buyer's ETH
  // has to travel ETH -> WETH -> numeraire -> coin.
  {
    inputs: [
      {
        components: [
          { name: "exactCurrency", type: "address" },
          {
            components: [
              { name: "intermediateCurrency", type: "address" },
              { name: "fee", type: "uint24" },
              { name: "tickSpacing", type: "int24" },
              { name: "hooks", type: "address" },
              { name: "hookData", type: "bytes" },
            ],
            name: "path",
            type: "tuple[]",
          },
          { name: "exactAmount", type: "uint128" },
        ],
        name: "params",
        type: "tuple",
      },
    ],
    name: "quoteExactInput",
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

export interface BaseQuote {
  amountOut: string;
  decimals: number;
  poolId: string;
  isDynamicFeePool?: boolean;
  /** The COIN's own pool key (unchanged field — existing callers depend on it). */
  poolKey?: any;
  /**
   * The hops the swap will actually take, in order. Length 1 for a WETH-paired
   * coin; length 2 when the coin is paired against a numeraire and the trade has
   * to route ETH/WETH -> numeraire -> coin (or the reverse on a sell).
   */
  route: RouteHop[];
  /**
   * ── THE FIELD THE UI SHOULD READ TO WARN OR BLOCK ──
   *
   * Total execution shortfall against the route's mid price, in basis points.
   * It INCLUDES every hop's LP fee, because that is what the buyer actually
   * gives up. A two-hop bridged route sits at a couple hundred bps even at
   * trivial size; through COIN — the thinnest allow-listed bridge at ~$68K of
   * active-tick depth (measured 2026-08-12) — it reaches ~730 bps at $5K and
   * ~1470 bps at $10K. NVDA (~$305K) and TSLA (~$165K) are correspondingly deeper.
   *
   * NOTE for consumers: on a SINGLE-hop Clanker pool this number is dominated by
   * the protocol's descending anti-sniper fee (80% decaying to a 5% floor over
   * 120s), not by pool depth — which is why the warn/refuse rules are scoped to
   * multi-hop routes.
   *
   * `null` means UNKNOWN (a pool price could not be read) — it does NOT mean
   * zero, and must not be rendered as "0%".
   */
  priceImpactBps: number | null;
}

/* -------------------------------------------------------------------------- */
/*                          Fetch Pool Info from API                           */
/* -------------------------------------------------------------------------- */

interface PoolInfo {
  poolId: string;
  lpFee: number;
  tick: number;
  liquidity: string;
  sqrtPriceX96: string;
}

async function getPoolInfoFromApi(
  tokenAddress: string,
  provider: ethers.providers.Provider,
  chainId: number = 8453
): Promise<PoolInfo | null> {
  const { uniStateView: STATE_VIEW } = getChain(chainId);
  try {
    // Fetch token info from our API route (avoids CORS)
    const response = await fetch(
      `/api/pool-info?token=${tokenAddress}&chainId=${chainId}`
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
    
    const result: PoolInfo & { poolHook?: string; isOurToken?: boolean; poolKey?: any } = {
      poolId,
      lpFee: slot0.lpFee,
      tick: slot0.tick,
      liquidity: liquidity.toString(),
      sqrtPriceX96: slot0.sqrtPriceX96.toString(),
    };

    if (data.isOurToken) {
      result.isOurToken = true;
      if (data.poolHook) result.poolHook = data.poolHook;
      if (data.poolKey) result.poolKey = data.poolKey;
      console.log("Pool key from DB:", data.poolKey);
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
  poolId?: string,
  chainId: number = 8453
): Promise<BaseQuote | null> {
  try {
    if (!amountIn || Number(amountIn) <= 0) return null;

    // Per-chain Uniswap v4 addresses (Base | Robinhood).
    const { uniQuoter: QUOTER, uniStateView: STATE_VIEW, weth: WETH } = getChain(chainId);

    console.log("=== V4 QUOTE DEBUG ===");
    console.log("Token In:", tokenInAddress);
    console.log("Token Out:", tokenOutAddress);
    console.log("Amount In:", amountIn);
    console.log("Pool ID provided:", poolId);

    // If selling ETH, use WETH address for pool lookup
    const actualTokenIn = tokenInAddress === ethers.constants.AddressZero ? WETH : tokenInAddress;
    const actualTokenOut = tokenOutAddress === ethers.constants.AddressZero ? WETH : tokenOutAddress;

    // Determine which token is the Clanker token (not WETH)
    const nonWethToken = actualTokenIn.toLowerCase() === WETH.toLowerCase() 
      ? actualTokenOut 
      : actualTokenIn;

    // Always fetch pool info from API to get hook address (even if poolId is known)
    const poolInfo = await getPoolInfoFromApi(nonWethToken, provider, chainId);
    const actualPoolId = poolId || poolInfo?.poolId;
    
    if (!actualPoolId) {
      console.error("Could not get pool ID");
      return null;
    }

    console.log("Pool ID:", actualPoolId);
    console.log("Pool info from API:", poolInfo ? { poolHook: (poolInfo as any)?.poolHook, isOurToken: (poolInfo as any)?.isOurToken, poolKey: (poolInfo as any)?.poolKey } : "null/failed");

    // Check if we have the hook address from our database
    const knownHook = (poolInfo as any)?.poolHook;
    const isOurToken = (poolInfo as any)?.isOurToken;
    // Also check if API returned a full pool key we can use directly
    const apiPoolKey = (poolInfo as any)?.poolKey;
    if (knownHook) {
      console.log("Known hook from database:", knownHook);
    }
    if (apiPoolKey) {
      console.log("Pool key from API:", apiPoolKey);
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

    // Use pool key from API (stored at deploy time — no brute-force needed)
    if (!apiPoolKey || !apiPoolKey.hooks) {
      console.error("Pool key not available from API. Token may not be in our database or pool_hook is missing.");
      return null;
    }

    const discoveredPoolKey: V4PoolKey = {
      currency0: apiPoolKey.currency0,
      currency1: apiPoolKey.currency1,
      fee: apiPoolKey.fee,
      tickSpacing: apiPoolKey.tickSpacing,
      hooks: apiPoolKey.hooks,
    };
    const effectivePoolId = actualPoolId;
    console.log("Pool key:", discoveredPoolKey);

    // Determine swap direction based on discovered pool key
    const isWethIn = actualTokenIn.toLowerCase() === WETH.toLowerCase();
    const zeroForOne = actualTokenIn.toLowerCase() === discoveredPoolKey.currency0.toLowerCase();

    console.log("Is WETH In:", isWethIn);
    console.log("Zero For One:", zeroForOne);

    /* ── Route resolution ──────────────────────────────────────────────────
     * The coin's pool is not necessarily paired against WETH. When it is paired
     * against a numeraire (NVDA/TSLA/COIN on Robinhood), a buyer paying ETH has
     * to travel ETH -> numeraire -> coin: ETH is not a currency in the coin's
     * pool, so a single hop has nothing to hop into and reverts.
     */
    const numeraireAddress =
      discoveredPoolKey.currency0.toLowerCase() === nonWethToken.toLowerCase()
        ? discoveredPoolKey.currency1
        : discoveredPoolKey.currency0;
    const bridgePoolKey = bridgePoolKeyFor(chainId, numeraireAddress);

    /* Native ETH is not always WETH.
     *
     * Uniswap v4 lets a pool hold NATIVE ETH (address(0)) rather than WETH, and
     * Robinhood's bridge pools do exactly that. Mapping the caller's ETH to WETH
     * before routing then asks for a currency the bridge does not contain, and
     * buildRoute correctly finds nothing. Verified on-chain: the WETH-shaped plan
     * reverted while eth_call on the same calldata succeeded.
     *
     * Only the ETH ends re-point; an ERC20 in/out is untouched, and a WETH-quoted
     * bridge (Base) keeps mapping to WETH exactly as before.
     */
    const bridgeIsNative =
      !!bridgePoolKey &&
      (bridgePoolKey.currency0.toLowerCase() === NATIVE_CURRENCY ||
        bridgePoolKey.currency1.toLowerCase() === NATIVE_CURRENCY);

    /* USDC-quoted numeraire (Base tokenized stocks): the bridge is stock<->USDC,
     * which has no ETH side, so an ETH buyer needs a third hop through the native
     * ETH<->USDC on-ramp (ETH -> USDC -> stock -> coin, and reverse on sell). The
     * on-ramp is native-quoted, so the ETH end of the route is native ETH, exactly
     * like a Robinhood bridge — buildSwapPlan then skips the WRAP/UNWRAP. */
    const usdc = usdcAddressFor(chainId);
    const bridgeUsesUsdc =
      !!bridgePoolKey &&
      !!usdc &&
      (bridgePoolKey.currency0.toLowerCase() === usdc ||
        bridgePoolKey.currency1.toLowerCase() === usdc);
    const onRampPoolKey = bridgeUsesUsdc ? ethUsdcOnRampPoolKey(chainId) : null;

    // The ETH end is native when the route touches a native-quoted pool — either
    // the bridge (Robinhood) or the ETH/USDC on-ramp (Base USDC-quoted numeraires).
    const routeUsesNativeEth = bridgeIsNative || !!onRampPoolKey;
    const routeCurrencyIn =
      routeUsesNativeEth && tokenInAddress === ethers.constants.AddressZero
        ? NATIVE_CURRENCY
        : actualTokenIn;
    const routeCurrencyOut =
      routeUsesNativeEth && tokenOutAddress === ethers.constants.AddressZero
        ? NATIVE_CURRENCY
        : actualTokenOut;

    const routeHookData = clankerHookData(chainId);
    const route = buildRoute({
      currencyIn: routeCurrencyIn,
      currencyOut: routeCurrencyOut,
      coinPoolKey: discoveredPoolKey,
      bridgePoolKey,
      onRampPoolKey,
      hookData: routeHookData,
      // The bridge hop uses the encoding proven against that exact pool in
      // production by lib/services/buybackService.ts, not the coin pool's.
      bridgeHookData: noReferrerHookData(),
      // The on-ramp is hookless, so empty hookData is correct (and ignored on-chain).
      onRampHookData: "0x",
    });

    if (!route) {
      console.error(
        `No route from ${actualTokenIn} to ${actualTokenOut}: the coin is paired against ` +
          `${numeraireAddress}, and no pool bridging that to the input is known on chain ${chainId}.`,
      );
      return null;
    }

    const isMultiHop = route.length > 1;
    // Dynamic fees anywhere on the route mean the executed fee is not knowable
    // ahead of time, so the wider slippage band applies to the whole route.
    const isDynamicFeePool = route.some((hop) => hop.poolKey.fee === DYNAMIC_FEE_FLAG);
    console.log(
      "Route:",
      route.map((h) => `${h.currencyIn} -> ${h.currencyOut} @ ${h.poolId}`),
    );

    /* ── Mid-price reference, for price impact ────────────────────────────
     * `getPoolInfoFromApi` already read slot0 for the coin's pool, so reuse it
     * and only pay for an extra getSlot0 on hops we do not already have (i.e.
     * exactly one extra read on a bridged route, and ZERO extra reads on every
     * WETH-paired coin, which is the entire live fleet).
     */
    const sqrtPriceByPoolId: Record<string, string> = {};
    // Live LP fee per pool, read from the SAME slot0 word as the price — so it
    // costs no extra RPC. Needed because the Quoter's output is fee-inclusive
    // while the mid price is not; comparing them charged the whole fee to
    // "impact" and refused fresh launches during the 80%->5% anti-sniper decay.
    const lpFeeByPoolId: Record<string, number> = {};
    const coinPoolIdDerived = poolIdFromKey(discoveredPoolKey);
    // Only reuse it if the id it was READ from is the id we will ROUTE through.
    // `actualPoolId` can be a caller-supplied override, so comparing against that
    // would risk attributing one pool's price to another.
    if (poolInfo?.sqrtPriceX96 && poolInfo.poolId?.toLowerCase() === coinPoolIdDerived) {
      sqrtPriceByPoolId[coinPoolIdDerived] = poolInfo.sqrtPriceX96;
      if (typeof poolInfo.lpFee === "number") lpFeeByPoolId[coinPoolIdDerived] = poolInfo.lpFee;
    } else if (poolInfo?.poolId) {
      // The stored pool id and the stored pool key disagree. Routing follows the
      // KEY (that is what the quoter prices and the router executes), so this is
      // not silently wrong — but it means one of the two DB columns is stale and
      // the fallback quote path would read the other pool. Loud, not fatal:
      // hard-failing here would take the live fleet offline if the invariant
      // turns out not to hold in production. Escalate to a hard assert once
      // verified against real rows.
      console.warn(
        `[baseSwap] pool key/id mismatch: stored poolId=${poolInfo.poolId} but the stored ` +
          `pool key hashes to ${coinPoolIdDerived}. Routing follows the key.`,
      );
    }
    const stateViewForPrices = new ethers.Contract(STATE_VIEW, STATE_VIEW_ABI, provider);
    const missingPriceHops = route.filter((hop) => !(hop.poolId in sqrtPriceByPoolId));
    if (missingPriceHops.length > 0) {
      const slots = await Promise.all(
        missingPriceHops.map((hop) =>
          stateViewForPrices.getSlot0(hop.poolId).catch(() => null),
        ),
      );
      missingPriceHops.forEach((hop, i) => {
        const s = slots[i];
        if (s) {
          sqrtPriceByPoolId[hop.poolId] = s.sqrtPriceX96.toString();
          if (s.lpFee !== undefined && s.lpFee !== null) lpFeeByPoolId[hop.poolId] = Number(s.lpFee);
        }
      });
    }

    const midOut = quoteRouteAtMidPrice(route, sqrtPriceByPoolId, parsedAmount);
    // Discount the mid by the fees the route will actually charge, so impact
    // measures DEPTH only. Null when any hop's fee is unreadable — that degrades
    // to "impact unknown, refuse nothing" rather than a fabricated refusal.
    const routeFees = routeLpFees(route, lpFeeByPoolId);
    const midOutForImpact =
      midOut !== null && midOut !== undefined && routeFees !== null
        ? feeAdjustedMidOut(midOut, routeFees)
        : null;

    /* ── The BRIDGE sub-route — what the impact gate should actually measure ──
     * A multi-hop route's shortfall is the bridge's DEPTH plus the coin pool's
     * anti-sniper FEE (80%→floor over ~120s). slot0.lpFee can't see that fee on a
     * fresh launch (it reads 0 until a swap sets it), so charging it to "impact"
     * refused early buys — the exact reason single-hop coins are scoped out of the
     * gate. The cap exists to protect against THIN BRIDGE depth, so measure impact
     * over the bridge hops only (everything except the coin's own pool). The coin
     * pool's own cost is already visible in the quoted output; it must not gate.
     */
    const coinHopIndex = route.findIndex(
      (h) => h.poolId.toLowerCase() === coinPoolIdDerived.toLowerCase(),
    );
    const bridgeHops = coinHopIndex >= 0 ? route.filter((_, i) => i !== coinHopIndex) : [];

    // Hook data for quoter — Doppler hooks use empty hook data
    const hookDataFormats = ["0x", "0x00"];
    console.log("Hook:", discoveredPoolKey.hooks);

    // Use the V4 Quoter contract for accurate quote
    const quoter = new ethers.Contract(QUOTER, QUOTER_ABI, provider);

    // Quote a single hop's exact-in output.
    const quoteHopOut = async (hop: RouteHop, amountIn: ethers.BigNumber): Promise<ethers.BigNumber> => {
      const r = await quoter.callStatic.quoteExactInputSingle({
        poolKey: {
          currency0: hop.poolKey.currency0,
          currency1: hop.poolKey.currency1,
          fee: hop.poolKey.fee,
          tickSpacing: hop.poolKey.tickSpacing,
          hooks: hop.poolKey.hooks,
        },
        zeroForOne: hop.zeroForOne,
        exactAmount: amountIn.toString(),
        hookData: hop.hookData,
      });
      return ethers.BigNumber.from(r.amountOut);
    };

    /**
     * Price impact over the BRIDGE sub-route only — the depth the cap protects —
     * excluding the coin's own pool (whose anti-sniper fee slot0 can't see and
     * which would otherwise refuse early buys). Falls back to the full-route
     * impact when the bridge can't be isolated, and to null (refuse nothing) on
     * any quote failure — same fail-open contract as the rest of this path.
     */
    const bridgeDepthImpactBps = async (
      fullActualOut: ethers.BigNumber,
    ): Promise<number | null> => {
      if (bridgeHops.length === 0 || coinHopIndex < 0) {
        return computePriceImpactBps(midOutForImpact, fullActualOut);
      }
      try {
        // Amount entering the bridge: the buyer's input when the coin pool is LAST
        // (a buy), or the coin hop's output when it is FIRST (a sell — quote it).
        const bridgeIn =
          coinHopIndex === 0 ? await quoteHopOut(route[0], parsedAmount) : parsedAmount;

        const bridgeActual =
          bridgeHops.length === 1
            ? await quoteHopOut(bridgeHops[0], bridgeIn)
            : ethers.BigNumber.from(
                (
                  await quoter.callStatic.quoteExactInput({
                    exactCurrency: bridgeHops[0].currencyIn,
                    path: bridgeHops.map((h) => ({
                      intermediateCurrency: h.currencyOut,
                      fee: h.poolKey.fee,
                      tickSpacing: h.poolKey.tickSpacing,
                      hooks: h.poolKey.hooks,
                      hookData: h.hookData,
                    })),
                    exactAmount: bridgeIn.toString(),
                  })
                ).amountOut,
              );

        const bMid = quoteRouteAtMidPrice(bridgeHops, sqrtPriceByPoolId, bridgeIn);
        const bFees = routeLpFees(bridgeHops, lpFeeByPoolId);
        const bMidForImpact =
          bMid !== null && bMid !== undefined && bFees !== null
            ? feeAdjustedMidOut(bMid, bFees)
            : null;
        return computePriceImpactBps(bMidForImpact, bridgeActual);
      } catch {
        return null;
      }
    };

    let lastQuoterError: any = null;

    /* ── Multi-hop quote ──────────────────────────────────────────────────
     * `quoteExactInput` simulates the WHOLE route, so the returned amount
     * already contains both hops' fees and both hops' depth-driven slippage.
     * That matters: it means the existing slippage band still protects against
     * price MOVEMENT between quote and execution and must not be widened to
     * absorb price IMPACT, which is already priced in here.
     */
    if (isMultiHop) {
      try {
        const quoteResult = await quoter.callStatic.quoteExactInput({
          exactCurrency: route[0].currencyIn,
          path: route.map((hop) => ({
            intermediateCurrency: hop.currencyOut,
            fee: hop.poolKey.fee,
            tickSpacing: hop.poolKey.tickSpacing,
            hooks: hop.poolKey.hooks,
            hookData: hop.hookData,
          })),
          exactAmount: parsedAmount.toString(),
        });

        const amountOutWei = ethers.BigNumber.from(quoteResult.amountOut);
        const amountOut = ethers.utils.formatUnits(amountOutWei, tokenOutDecimals);
        // Impact = the BRIDGE sub-route's depth, not the full route (which folds in
        // the coin pool's anti-sniper fee slot0 can't see — see the bridgeHops note).
        // Falls back to full-route impact if the bridge can't be isolated/quoted.
        const impact = await bridgeDepthImpactBps(amountOutWei);
        console.log("Multi-hop quote - Amount Out:", amountOut, "bridgeImpactBps:", impact);
        console.log("=== END V4 QUOTE DEBUG ===");

        return {
          amountOut,
          decimals: tokenOutDecimals,
          poolId: actualPoolId,
          isDynamicFeePool,
          poolKey: discoveredPoolKey,
          route,
          priceImpactBps: impact,
        };
      } catch (multiHopError: any) {
        // No mid-price fallback here. On a single hop the sqrtPrice estimate is a
        // reasonable stand-in, but on a thin bridged route it ignores depth
        // entirely and would understate the cost by double digits — quoting a
        // number that optimistic on a real buy is worse than quoting nothing.
        console.error("Multi-hop quoter failed:", multiHopError?.message);
        console.log("=== END V4 QUOTE DEBUG ===");
        return null;
      }
    }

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

        return {
          amountOut,
          decimals: tokenOutDecimals,
          poolId: actualPoolId,
          isDynamicFeePool,
          poolKey: discoveredPoolKey,
          route,
          priceImpactBps: computePriceImpactBps(midOutForImpact, amountOutWei),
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
      poolKey: discoveredPoolKey,
      route,
      // The fallback IS the mid-price model with a fee haircut, so it cannot
      // measure its own depth error. Reporting a number here would be reporting
      // the fee, dressed up as impact. Unknown is the honest answer.
      priceImpactBps: null,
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
  poolId?: string,
  chainId: number = 8453,
  opts: {
    /**
     * Refuse the swap above this quoted price impact. Defaults to
     * MAX_PRICE_IMPACT_BPS. Pass 0 to disable (only after the user has been
     * shown the number and explicitly accepted it).
     */
    maxPriceImpactBps?: number;
    /**
     * Raw output amount the user was shown and approved. The slippage floor is
     * anchored to THIS, not to the re-quote below — otherwise the price can move
     * any distance between display and signature and the swap still fills.
     */
    expectedAmountOutRaw?: string | null;
  } = {},
): Promise<SwapResult> {
  try {
    const provider = signer.provider!;
    const user = await signer.getAddress();

    // Per-chain Uniswap v4 addresses (Base | Robinhood).
    const {
      uniUniversalRouter: UNIVERSAL_ROUTER,
      weth: WETH,
      label: CHAIN_LABEL,
    } = getChain(chainId);

    console.log("=== EXECUTING SWAP ===");
    console.log("User:", user);
    console.log("Token In:", tokenInAddress);
    console.log("Token Out:", tokenOutAddress);
    console.log("Amount In:", amountIn);

    // Check we're on the target chain.
    const network = await provider.getNetwork();
    if (network.chainId !== chainId) {
      return { ok: false, reason: `Please switch to ${CHAIN_LABEL} network` };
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

    // Get quote first (this also validates the pool exists). Reads go through a
    // dedicated provider on the TOKEN's chain (not the wallet's injected provider,
    // which can return 0x for view calls), and MUST pass chainId so the correct
    // chain's StateView/Quoter are used (default 8453 would read Base and revert).
    const readProvider = new ethers.providers.StaticJsonRpcProvider(getChain(chainId).rpcUrl, chainId);
    const quote = await getBaseQuote(
      readProvider,
      tokenInAddress,
      tokenOutAddress,
      amountIn,
      tokenInDecimals,
      poolId,
      chainId
    );

    if (!quote) {
      return { ok: false, reason: "Failed to get quote. Pool may not exist or have no liquidity." };
    }

    console.log("Quote received:", quote.amountOut, "tokens");
    console.log("Is Dynamic Fee Pool:", quote.isDynamicFeePool);

    // Parse amounts
    const amountInWei = ethers.utils.parseUnits(amountIn, tokenInDecimals);
    const amountOutWei = ethers.utils.parseUnits(quote.amountOut, quote.decimals);
    
    // Dynamic fee pools have variable fees; use a wider slippage tolerance but still protect the user
    // Static fee pools use the standard slippage
    const slippageBps = quote.isDynamicFeePool ? DYNAMIC_FEE_SLIPPAGE_BPS : SLIPPAGE_BPS;
    if (quote.isDynamicFeePool) {
      console.log(`Dynamic fee pool detected - using ${DYNAMIC_FEE_SLIPPAGE_BPS / 100}% slippage protection`);
    }
    // Anchored to the user-approved figure when the caller supplies one; see
    // ./minAmountOut.ts for why deriving it from `quote` alone is unsafe.
    const minAmountOut = computeMinAmountOut({
      freshQuoteRaw: amountOutWei,
      userApprovedRaw: opts.expectedAmountOutRaw,
      slippageBps,
    });
    if (opts.expectedAmountOutRaw) {
      console.log("Min out anchored to user-approved:", opts.expectedAmountOutRaw);
    } else {
      console.warn("[baseSwap] no user-approved amount supplied — slippage floor derived from an internal re-quote the user never saw");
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

    // The route the quote was actually priced against. Never re-derive it here:
    // executing a different route than the one that produced `minAmountOut`
    // would silently apply the wrong slippage floor.
    const route = quote.route;
    if (!route || route.length === 0) {
      return { ok: false, reason: "Could not determine a swap route for this token." };
    }
    // Native ETH and WETH are the same asset to the user, and a native-quoted
    // bridge routes the former. Comparing against WETH unconditionally rejected
    // every non-WETH-numeraire trade. See ./routeMatchesTrade.ts.
    const routeMismatch = routeMatchesTrade({
      route,
      actualTokenIn,
      actualTokenOut,
      isEthIn,
      isEthOut: tokenOutAddress === ethers.constants.AddressZero,
    });
    if (routeMismatch) {
      return { ok: false, reason: routeMismatch };
    }
    console.log("Using pool key from quote:", quote.poolKey);
    console.log(
      "Route:",
      route.map((h) => `${h.currencyIn} -> ${h.currencyOut}`),
      "priceImpactBps:",
      quote.priceImpactBps,
    );

    // A client-side warning is a UX hint and proves nothing. This is the last
    // point before the transaction is signed, so the refusal lives here.
    const maxImpactBps = opts.maxPriceImpactBps ?? MAX_PRICE_IMPACT_BPS;
    if (exceedsPriceImpactLimit(quote.priceImpactBps, maxImpactBps, route.length)) {
      const pct = ((quote.priceImpactBps as number) / 100).toFixed(1);
      return {
        ok: false,
        reason:
          `This trade would lose about ${pct}% of your input to price impact — the pool is too ` +
          `thin for this size. Try a much smaller amount.`,
      };
    }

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

    // Check if output is ETH (need to unwrap WETH)
    const isEthOut = tokenOutAddress === ethers.constants.AddressZero;

    // Encode the plan. One hop encodes exactly as it always has (byte-identical,
    // asserted in __tests__/routePlan.test.ts against a verbatim copy of the old
    // encoder); more than one hop encodes as SWAP_EXACT_IN over a PathKey[].
    const plan = buildSwapPlan({
      hops: route,
      amountInWei: amountInWei.toString(),
      minAmountOutWei: minAmountOut.toString(),
      isEthIn,
      isEthOut,
      chainId, // per-router multi-hop encoding (Robinhood 5-field vs Base SDK 4-field)
    });
    const routePlanner = { commands: plan.commands, inputs: plan.inputs };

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
      // Scales with the route: a bridged buy runs a second pool swap and a
      // second hook callback, which the old flat 800000 did not budget for.
      gasLimit = fallbackGasLimit(route.length);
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
      // Hook error 0x8b063d73 (insufficient output/slippage)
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
