/**
 * Uniswap v4 route construction and Universal Router plan encoding.
 *
 * WHY THIS MODULE EXISTS
 * ----------------------
 * `baseSwap.ts` could only ever encode ONE hop: it wrapped the buyer's ETH to
 * WETH and swapped straight into the coin's pool. That is correct only while
 * every coin is paired against WETH. The moment a coin is paired against a
 * different numeraire (NVDA/TSLA/COIN), the wrapped WETH is not a currency in the coin's
 * pool at all — there is nothing to hop into and the buy reverts. The coin would
 * ship unbuyable.
 *
 * So the route becomes data instead of an assumption: a list of hops, each
 * carrying its own pool key and hook data. One hop for a WETH-paired coin
 * (encoded through `SWAP_EXACT_IN_SINGLE`, byte-for-byte as before — every coin
 * live today depends on that), two hops for a numeraire-paired coin
 * (ETH -> numeraire -> coin, encoded through `SWAP_EXACT_IN` + `PathKey[]`).
 *
 * Everything here is PURE: no provider, no signer, no network. That is
 * deliberate — the encoding is the part that moves money and it has to be
 * testable without an RPC.
 */
import { ethers } from "ethers";
import { Actions, V4Planner } from "@uniswap/v4-sdk";
import { CommandType, RoutePlanner } from "@uniswap/universal-router-sdk";

import { getChain } from "@/lib/chains/registry";
import { getNumeraire, usdcAddressFor, ethUsdcOnRampFor } from "@/lib/launch/numeraires";

/* -------------------------------------------------------------------------- */
/*                                  Constants                                  */
/* -------------------------------------------------------------------------- */

/** Universal Router sentinel meaning "the router itself". */
export const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
/** Universal Router sentinel meaning "whoever called execute()". */
export const MSG_SENDER = "0x0000000000000000000000000000000000000001";

/** v4 pool-key `fee` value that marks a dynamic-fee pool. */
export const DYNAMIC_FEE_FLAG = 0x800000;

/** Uniswap v4 represents native ETH as address(0), not as WETH. */
export const NATIVE_CURRENCY = "0x0000000000000000000000000000000000000000";

/* -------------------------------------------------------------------------- */
/*                                    Types                                    */
/* -------------------------------------------------------------------------- */

export interface V4PoolKey {
  currency0: string;
  currency1: string;
  fee: number;
  tickSpacing: number;
  hooks: string;
}

/** One pool traversal. `currencyIn`/`currencyOut` are resolved, not implied. */
export interface RouteHop {
  poolKey: V4PoolKey;
  currencyIn: string;
  currencyOut: string;
  /** True when `currencyIn` is the pool's currency0. */
  zeroForOne: boolean;
  /** Passed to the pool's hook. Chain-specific — see `clankerHookData`. */
  hookData: string;
  /** keccak256(abi.encode(poolKey)) — the id StateView/Quoter are keyed by. */
  poolId: string;
}

export interface EncodedPlan {
  /** Universal Router `commands` byte string. */
  commands: string;
  /** Universal Router `inputs`. */
  inputs: string[];
  /** The finalized V4 action blob (also present inside `inputs`). Exposed for tests. */
  actions: string;
}

const lc = (a: string) => a.toLowerCase();

/* -------------------------------------------------------------------------- */
/*                                 Pool ids                                    */
/* -------------------------------------------------------------------------- */

/**
 * A v4 pool id is `keccak256(abi.encode(PoolKey))`. We derive it rather than
 * trusting a stored string so a wrong hook/tickSpacing surfaces as a mismatch
 * here instead of as a revert (or worse, a swap through the wrong pool).
 */
export function poolIdFromKey(key: V4PoolKey): string {
  // Lower-case before encoding. ethers rejects a mixed-case address whose EIP-55
  // checksum does not verify, and `deployed_tokens.pool_hook` holds whatever the
  // chain registry contained when the row was written — Base's hook shipped with
  // a bad checksum, so those rows would throw here and take the whole quote to
  // null ("No liquidity pool found for this token"). The pool id is a hash of the
  // 20 raw bytes; capitalisation is not part of the identity.
  return ethers.utils.keccak256(
    ethers.utils.defaultAbiCoder.encode(
      ["address", "address", "uint24", "int24", "address"],
      [
        key.currency0.toLowerCase(),
        key.currency1.toLowerCase(),
        key.fee,
        key.tickSpacing,
        key.hooks.toLowerCase(),
      ],
    ),
  );
}

/* -------------------------------------------------------------------------- */
/*                              Bridge pools                                   */
/* -------------------------------------------------------------------------- */

/**
 * Pool parameters for the numeraire<->WETH pool a non-WETH numeraire is routed
 * through. `lib/launch/numeraires.ts` owns the *identity* of that pool (its
 * reviewed pool id); this table holds the parameters that hash to it.
 *
 * Keyed `chainId:numeraireAddress` (lower-case). Every entry is checked against
 * the registry's pool id before use — a typo here fails closed, it does not
 * silently route through some other pool.
 */
/**
 * Fail closed when a pool key does not hash to the pool id we expected.
 *
 * Routing real funds through an unidentified pool is strictly worse than not
 * trading at all: a wrong hook or tickSpacing silently names a DIFFERENT pool,
 * which may be empty (revert, merely annoying) or attacker-seeded (drained).
 */
export function assertPoolKeyMatches(key: V4PoolKey, expectedPoolId: string, label: string): void {
  const derived = poolIdFromKey(key);
  if (derived.toLowerCase() !== expectedPoolId.toLowerCase()) {
    throw new Error(
      `Pool parameters for ${label} hash to ${derived}, but ${expectedPoolId} was expected. Refusing to route.`,
    );
  }
}

/**
 * The numeraire<->WETH pool key used to bridge a buyer's ETH into a non-WETH
 * numeraire, or null when no bridge is needed (WETH) or none is known.
 *
 * Throws only when a bridge IS configured but its parameters do not hash to the
 * pool id the numeraire registry declares — that is a code bug, and routing
 * through an unknown pool with real funds is strictly worse than failing.
 */
export function bridgePoolKeyFor(chainId: number, numeraireAddress: string): V4PoolKey | null {
  const numeraire = getNumeraire(chainId, numeraireAddress);
  if (!numeraire) return null;
  const source = numeraire.priceSource;
  if (source.kind !== "v4-twap") return null; // WETH / fiat-peg need no bridge

  // The counterparty is whatever the pool actually holds. Robinhood's v4 pools
  // are quoted in NATIVE ETH (address(0)); Base's tokenized stocks are quoted in
  // USDC. Assuming WETH for either builds a key that hashes to a pool which does
  // not exist.
  const quote =
    source.quote === "native-eth"
      ? NATIVE_CURRENCY
      : source.quote === "usdc"
        ? usdcAddressFor(chainId)
        : getChain(chainId).weth;
  if (!quote) return null; // usdc-quoted but no USDC configured on this chain

  const [currency0, currency1] =
    lc(quote) < lc(numeraire.address) ? [quote, numeraire.address] : [numeraire.address, quote];

  const key: V4PoolKey = { currency0: lc(currency0), currency1: lc(currency1), ...source.bridge };

  assertPoolKeyMatches(key, source.poolId, `${numeraire.symbol} bridge on chain ${chainId}`);
  return key;
}

/**
 * The native-ETH ↔ USDC on-ramp pool key for a chain, or null if none is
 * configured. Used to prepend ETH→USDC (and append USDC→ETH on sell) around a
 * USDC-quoted numeraire's bridge, so an ETH buyer can reach a stock-paired coin:
 * ETH → USDC → stock → coin. Fails closed if the params don't hash to the pinned
 * pool id — never routes buyer funds through an unidentified pool.
 */
export function ethUsdcOnRampPoolKey(chainId: number): V4PoolKey | null {
  const p = ethUsdcOnRampFor(chainId);
  const usdc = usdcAddressFor(chainId);
  if (!p || !usdc) return null;
  // Native ETH (address(0)) sorts before USDC, so it is currency0.
  const key: V4PoolKey = {
    currency0: NATIVE_CURRENCY,
    currency1: lc(usdc),
    fee: p.fee,
    tickSpacing: p.tickSpacing,
    hooks: p.hooks,
  };
  assertPoolKeyMatches(key, p.poolId, `ETH/USDC on-ramp on chain ${chainId}`);
  return key;
}

/* -------------------------------------------------------------------------- */
/*                                 Hook data                                   */
/* -------------------------------------------------------------------------- */

/**
 * Clanker hooks decode hookData as `abi.encode(address referrer, bytes data)`.
 * Base's dynamic hook tolerates empty "0x"; Robinhood's static hook reverts on
 * it (a `require` inside the hook), so it needs the explicit no-referrer
 * encoding. Verified on Robinhood mainnet: "0x" reverts, this encoding succeeds.
 *
 * Lifted out of `executeBaseSwap` unchanged so the quirk survives the refactor.
 * This is the COIN pool's hookData; the bridge hop gets `noReferrerHookData()`
 * (see below) because that form is proven against the bridge pool itself.
 */
export function clankerHookData(chainId: number): string {
  return chainId === 8453 ? "0x" : noReferrerHookData();
}

/**
 * `abi.encode(address(0), "0x")` — the Clanker hooks' explicit no-referrer form.
 *
 * Used for the BRIDGE hop specifically. `lib/services/buybackService.ts` has
 * swapped a numeraire/WETH pool in production with exactly this encoding, so it is
 * proven against that pool; "0x" is only proven against *other* Base pools that
 * happen to share the hook contract. On a hop that moves real buyer funds,
 * evidence about the actual pool beats inference from a sibling.
 */
export function noReferrerHookData(): string {
  return ethers.utils.defaultAbiCoder.encode(
    ["address", "bytes"],
    [ethers.constants.AddressZero, "0x"],
  );
}

/* -------------------------------------------------------------------------- */
/*                              Route building                                 */
/* -------------------------------------------------------------------------- */

function poolHas(key: V4PoolKey, address: string): boolean {
  const a = lc(address);
  return lc(key.currency0) === a || lc(key.currency1) === a;
}

function otherSide(key: V4PoolKey, address: string): string {
  return lc(key.currency0) === lc(address) ? key.currency1 : key.currency0;
}

function makeHop(poolKey: V4PoolKey, currencyIn: string, hookData: string): RouteHop {
  const zeroForOne = lc(currencyIn) === lc(poolKey.currency0);
  return {
    poolKey,
    currencyIn,
    currencyOut: zeroForOne ? poolKey.currency1 : poolKey.currency0,
    zeroForOne,
    hookData,
    poolId: poolIdFromKey(poolKey),
  };
}

/**
 * Resolve `currencyIn -> currencyOut` into an ordered list of hops.
 *
 * Both currencies must already be WETH-normalised (native ETH is represented by
 * WETH here; the wrap/unwrap is a Universal Router concern, handled in
 * `buildSwapPlan`).
 *
 * Returns null when no route exists with the pools we were given — the caller
 * must surface that rather than guessing, because a guessed route is a revert
 * at best and a swap through the wrong pool at worst.
 */
export function buildRoute(params: {
  currencyIn: string;
  currencyOut: string;
  /** The launched coin's own pool (from the DB via /api/pool-info). */
  coinPoolKey: V4PoolKey;
  /** numeraire<->WETH/USDC pool, or null for a WETH-paired coin. */
  bridgePoolKey?: V4PoolKey | null;
  /** ETH<->USDC on-ramp, for a USDC-quoted numeraire so ETH can reach the coin. */
  onRampPoolKey?: V4PoolKey | null;
  /** hookData for the COIN's own pool. */
  hookData: string;
  /** hookData for the bridge pool. Defaults to `hookData`. See `noReferrerHookData`. */
  bridgeHookData?: string;
  /** hookData for the on-ramp pool. Defaults to "0x" (the on-ramp is hookless). */
  onRampHookData?: string;
}): RouteHop[] | null {
  const { currencyIn, currencyOut, coinPoolKey, bridgePoolKey, onRampPoolKey, hookData } = params;
  const bridgeHookData = params.bridgeHookData ?? hookData;
  const onRampHookData = params.onRampHookData ?? "0x";
  if (lc(currencyIn) === lc(currencyOut)) return null;

  // Direct: both sides live in the coin's own pool (every WETH-paired coin, and
  // a numeraire-denominated trade of a numeraire-paired coin).
  if (poolHas(coinPoolKey, currencyIn) && poolHas(coinPoolKey, currencyOut)) {
    return [makeHop(coinPoolKey, currencyIn, hookData)];
  }

  if (!bridgePoolKey) return null;

  // Sell: coin -> numeraire (coin pool) -> WETH/USDC (bridge pool).
  if (poolHas(coinPoolKey, currencyIn) && poolHas(bridgePoolKey, currencyOut)) {
    const intermediate = otherSide(coinPoolKey, currencyIn);
    if (!poolHas(bridgePoolKey, intermediate)) return null;
    return [makeHop(coinPoolKey, currencyIn, hookData), makeHop(bridgePoolKey, intermediate, bridgeHookData)];
  }

  // Buy: WETH/USDC -> numeraire (bridge pool) -> coin (coin pool).
  if (poolHas(bridgePoolKey, currencyIn) && poolHas(coinPoolKey, currencyOut)) {
    const intermediate = otherSide(bridgePoolKey, currencyIn);
    if (!poolHas(coinPoolKey, intermediate)) return null;
    return [makeHop(bridgePoolKey, currencyIn, bridgeHookData), makeHop(coinPoolKey, intermediate, hookData)];
  }

  // ── 3-hop, USDC-quoted numeraire: bridge the ETH end through the ETH/USDC pool ──
  // Only when the 2-hop above found nothing, i.e. the caller's currency is not a
  // side of the bridge (an ETH buyer whose bridge is USDC-quoted).
  if (onRampPoolKey) {
    // Buy: ETH -> USDC (on-ramp) -> numeraire (bridge) -> coin (coin pool).
    if (poolHas(onRampPoolKey, currencyIn) && poolHas(coinPoolKey, currencyOut)) {
      const usdc = otherSide(onRampPoolKey, currencyIn); // USDC
      const numeraire = poolHas(bridgePoolKey, usdc) ? otherSide(bridgePoolKey, usdc) : null;
      if (numeraire && poolHas(coinPoolKey, numeraire)) {
        return [
          makeHop(onRampPoolKey, currencyIn, onRampHookData),
          makeHop(bridgePoolKey, usdc, bridgeHookData),
          makeHop(coinPoolKey, numeraire, hookData),
        ];
      }
    }
    // Sell: coin -> numeraire (coin pool) -> USDC (bridge) -> ETH (on-ramp).
    if (poolHas(coinPoolKey, currencyIn) && poolHas(onRampPoolKey, currencyOut)) {
      const numeraire = otherSide(coinPoolKey, currencyIn);
      const usdc = poolHas(bridgePoolKey, numeraire) ? otherSide(bridgePoolKey, numeraire) : null;
      if (usdc && poolHas(onRampPoolKey, usdc)) {
        return [
          makeHop(coinPoolKey, currencyIn, hookData),
          makeHop(bridgePoolKey, numeraire, bridgeHookData),
          makeHop(onRampPoolKey, usdc, onRampHookData),
        ];
      }
    }
  }

  return null;
}

/**
 * Ceiling above which a fill is refused outright.
 *
 * 2500 bps is not a "reasonable trade" threshold — it is a catastrophe stop. At
 * a quarter of the input lost to the route, no user meant to press that button.
 * On today's depths that is roughly a $17K buy through COIN, the thinnest of the
 * three bridges (~$68K active-tick, measured 2026-08-12); NVDA (~$305K) and TSLA
 * (~$165K) need proportionally larger trades to reach it. Deliberately generous:
 * the tasteful warn/block band belongs to the UI, but the UI is a hint and
 * cannot be the only thing standing between a user and this.
 *
 * Applies to MULTI-HOP routes only — see `exceedsPriceImpactLimit`. On a single
 * hop the shortfall is mostly the anti-sniper fee, not depth.
 */
export const MAX_PRICE_IMPACT_BPS = 2500;

/**
 * Whether a quoted impact must be refused.
 *
 * `null` (unknown) does NOT block: `getBaseQuote`'s manual fallback legitimately
 * reports null, and blocking there would take every coin that path serves
 * offline — a bigger failure than the one being prevented. Unknown is surfaced
 * to the UI, not enforced here. A limit <= 0 disables the gate.
 */
export function exceedsPriceImpactLimit(
  priceImpactBps: number | null | undefined,
  limitBps: number = MAX_PRICE_IMPACT_BPS,
  /**
   * Hops in the route. The cap applies only to bridged (multi-hop) trades.
   *
   * `priceImpactBps` includes every hop's LP fee, and on a single-hop Clanker
   * pool that fee is the protocol's own anti-sniper tax — 80% decaying to a 5%
   * floor over 120s on EVERY launch. Capping it there blocked buying for the
   * first two minutes of every coin's life and measured fee, not thinness.
   */
  hopCount: number = 2,
): boolean {
  if (priceImpactBps === null || priceImpactBps === undefined) return false;
  if (limitBps <= 0) return false;
  if (hopCount < 2) return false;
  return priceImpactBps > limitBps;
}

/**
 * Gas limit to use when `estimateGas` reverts (which it does routinely, e.g.
 * when the wallet's RPC can't simulate the hook).
 *
 * 800k was calibrated against a SINGLE hop. A two-hop route runs a second pool
 * swap plus a second Clanker hook callback, so reusing 800k would risk the
 * transaction running out of gas mid-swap on a real buy. Scale it with the
 * route; the one-hop value is deliberately unchanged.
 */
export function fallbackGasLimit(hopCount: number): number {
  const SINGLE_HOP = 800_000;
  // MEASURED on Base mainnet, not guessed. A two-hop ETH->numeraire->coin trade
  // consumed 1,317,161 gas buying and 1,370,488 selling, with eth_estimateGas
  // reporting up to 1,573,115. The previous 400k/hop produced 1,200,000 and
  // reverted two real transactions, burning the sender's gas both times — a hop
  // through a second Clanker hook costs roughly as much as the first, not half.
  const PER_EXTRA_HOP = 900_000;
  return SINGLE_HOP + Math.max(0, hopCount - 1) * PER_EXTRA_HOP;
}

/* -------------------------------------------------------------------------- */
/*                            Plan encoding                                    */
/* -------------------------------------------------------------------------- */

/**
 * ABI for `SWAP_EXACT_IN` params as the DEPLOYED Universal Router decodes them.
 *
 * @uniswap/v4-sdk 1.25.0 encodes four fields:
 *   (address currencyIn, PathKey[] path, uint128 amountIn, uint128 amountOutMinimum)
 * The router reads FIVE, with a `bytes` member sitting third:
 *   (address currencyIn, PathKey[] path, bytes extra, uint128 amountIn, uint128 amountOutMinimum)
 *
 * Under the SDK's layout the word holding `amountIn` is read as the OFFSET to
 * that `bytes`. A real trade amount is an enormous offset, so the read lands out
 * of bounds and v4-periphery's calldata decoder aborts with a bare `revert(0,0)`
 * — no selector, ~2.1k gas, and `PoolManager.swap` never runs. That empty revert
 * is what made every equity-paired coin unbuyable and unsellable, while quoting
 * fine (the Quoter does not go through this path).
 *
 * Verified two ways: a Uniswap-frontend swap on the same pool
 * (0xcac3ab551398a7032e9d00da9f79a8895d9caac2147c456341dba034f806f89a, status 1)
 * carries this five-word head and trailing empty `bytes`; and `eth_call` of a
 * two-hop buy succeeds with this layout and reverts with the SDK's.
 *
 * `extra` is always empty — nothing observed on-chain populates it, and encoding
 * it empty reproduces exactly what the working transactions send.
 *
 * Only multi-hop routes reach here. Single-hop uses `SWAP_EXACT_IN_SINGLE`, whose
 * SDK encoding the router accepts unchanged, which is why the WETH-paired fleet
 * has always traded fine.
 */
const EXACT_IN_PARAMS_ABI =
  "(address currencyIn," +
  "(address intermediateCurrency,uint256 fee,int24 tickSpacing,address hooks,bytes hookData)[] path," +
  "bytes extra,uint128 amountIn,uint128 amountOutMinimum)";

export function encodeExactInParams(params: {
  currencyIn: string;
  path: Array<{
    intermediateCurrency: string;
    fee: number;
    tickSpacing: number;
    hooks: string;
    hookData: string;
  }>;
  amountIn: string;
  amountOutMinimum: string;
}): string {
  return ethers.utils.defaultAbiCoder.encode([EXACT_IN_PARAMS_ABI], [{ ...params, extra: "0x" }]);
}

/**
 * Encode a route into Universal Router `commands` / `inputs`.
 *
 * Single-hop output is byte-identical to the encoder this replaced — asserted
 * against a verbatim copy of the old code in
 * `__tests__/routePlan.test.ts`. Do not "tidy" the single-hop branch.
 *
 * Multi-hop uses `Actions.SWAP_EXACT_IN`, encoded by `encodeExactInParams` rather
 * than by the SDK — see that function for why the SDK's ABI is wrong for the
 * deployed router. Each `PathKey` names the
 * currency coming OUT of that hop; the router re-derives the pool key and swap
 * direction from (currencyIn so far, intermediateCurrency) — which is why we
 * never encode `zeroForOne` per hop, only sorted-pool parameters.
 */
export function buildSwapPlan(params: {
  hops: RouteHop[];
  amountInWei: string;
  minAmountOutWei: string;
  isEthIn: boolean;
  isEthOut: boolean;
  /**
   * Which chain's Universal Router this plan is for. Multi-hop SWAP_EXACT_IN is
   * encoded per-router: Robinhood's deployed router reads the hand-rolled 5-field
   * struct (see encodeExactInParams); Base/Arbitrum's routers use the SDK's
   * standard 4-field encoding. Single-hop is identical on all. Defaults to the
   * SDK encoding when unset.
   */
  chainId?: number;
}): EncodedPlan {
  const { hops, amountInWei, minAmountOutWei, isEthIn, isEthOut } = params;
  if (hops.length === 0) {
    throw new Error("buildSwapPlan: empty route — refusing to encode a no-op swap");
  }

  const v4Planner = new V4Planner();
  const routePlanner = new RoutePlanner();

  const inputCurrency = hops[0].currencyIn;
  const outputCurrency = hops[hops.length - 1].currencyOut;

  if (hops.length === 1) {
    const hop = hops[0];
    v4Planner.addAction(Actions.SWAP_EXACT_IN_SINGLE, [
      {
        poolKey: {
          currency0: hop.poolKey.currency0,
          currency1: hop.poolKey.currency1,
          fee: hop.poolKey.fee,
          tickSpacing: hop.poolKey.tickSpacing,
          hooks: hop.poolKey.hooks,
        },
        zeroForOne: hop.zeroForOne,
        amountIn: amountInWei,
        amountOutMinimum: minAmountOutWei,
        hookData: hop.hookData,
      },
    ]);
  } else {
    const path = hops.map((hop) => ({
      intermediateCurrency: hop.currencyOut,
      fee: hop.poolKey.fee,
      tickSpacing: hop.poolKey.tickSpacing,
      hooks: hop.poolKey.hooks,
      hookData: hop.hookData,
    }));
    // Robinhood's deployed Universal Router reads a 5-field SWAP_EXACT_IN struct,
    // so it needs the hand-rolled encoding (the SDK's 4-field layout reverts there
    // with a bare revert(0,0)). Base/Arbitrum's routers use the SDK's standard
    // 4-field encoding, and REJECT the 5-field one (a hop reads a zero amount and
    // the pool aborts with SwapAmountCannotBeZero). Verified via eth_call on both
    // routers. Single-hop is identical on all chains and untouched.
    if (params.chainId === 4663) {
      v4Planner.params.push(
        encodeExactInParams({
          currencyIn: inputCurrency,
          path,
          amountIn: amountInWei,
          amountOutMinimum: minAmountOutWei,
        }),
      );
      v4Planner.actions = v4Planner.actions.concat(
        Actions.SWAP_EXACT_IN.toString(16).padStart(2, "0"),
      );
    } else {
      v4Planner.addAction(Actions.SWAP_EXACT_IN, [
        { currencyIn: inputCurrency, path, amountIn: amountInWei, amountOutMinimum: minAmountOutWei },
      ]);
    }
  }

  // Whether the first hop's pool holds native ETH rather than WETH. When it does,
  // the ETH must go straight into the pool: wrapping first produces a currency the
  // pool does not contain, which reverts on-chain even though `eth_call` passes.
  const isNativeIn = lc(inputCurrency) === lc(NATIVE_CURRENCY);

  // SETTLE(currency, amount, payerIsUser). ETH that we wrapped is held by the
  // router, so the router pays (payerIsUser=false). Native ETH forwarded as
  // msg.value is likewise paid by the router. An ERC20 input is pulled from the
  // user through Permit2 (payerIsUser=true).
  v4Planner.addAction(Actions.SETTLE, [inputCurrency, amountInWei, !isEthIn]);

  const isNativeOut = lc(outputCurrency) === lc(NATIVE_CURRENCY);
  // Mirror of the wrap guard: a native-quoted pool already pays out ETH, so
  // UNWRAP_WETH would try to unwrap WETH the router never received.
  if (isEthOut && !isNativeOut) {
    // Router keeps the WETH so UNWRAP_WETH can convert it; amount 0 = full delta.
    v4Planner.addAction(Actions.TAKE, [outputCurrency, ADDRESS_THIS, 0]);
  } else {
    v4Planner.addAction(Actions.TAKE_ALL, [outputCurrency, minAmountOutWei]);
  }

  const actions = v4Planner.finalize();

  // Only wrap when the pool actually wants WETH. A native-quoted pool takes the
  // msg.value directly, so WRAP_ETH here would swap into a currency it does not hold.
  if (isEthIn && !isNativeIn) {
    routePlanner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, amountInWei]);
  }
  routePlanner.addCommand(CommandType.V4_SWAP, [actions]);
  if (isEthOut && !isNativeOut) {
    routePlanner.addCommand(CommandType.UNWRAP_WETH, [MSG_SENDER, minAmountOutWei]);
  }

  return { commands: routePlanner.commands, inputs: routePlanner.inputs, actions };
}

/* -------------------------------------------------------------------------- */
/*                               Price impact                                  */
/* -------------------------------------------------------------------------- */

/**
 * Output at the pool's CURRENT price, ignoring depth — i.e. the fill an
 * infinitely deep pool would give.
 *
 * `sqrtPriceX96` encodes the ratio of RAW token amounts (`sqrt(token1/token0) *
 * 2^96`), so raw-in maps to raw-out with no decimal adjustment. Both
 * multiplications are split around Q96 to stay inside uint256.
 */
export function midPriceOut(
  sqrtPriceX96: ethers.BigNumberish,
  amountInRaw: ethers.BigNumberish,
  zeroForOne: boolean,
): ethers.BigNumber {
  const Q96 = ethers.BigNumber.from(2).pow(96);
  const sqrtP = ethers.BigNumber.from(sqrtPriceX96);
  const amountIn = ethers.BigNumber.from(amountInRaw);
  if (sqrtP.isZero()) return ethers.BigNumber.from(0);

  if (zeroForOne) {
    return amountIn.mul(sqrtP).div(Q96).mul(sqrtP).div(Q96);
  }
  return amountIn.mul(Q96).div(sqrtP).mul(Q96).div(sqrtP);
}

/**
 * Compound `midPriceOut` across every hop. Returns null if any hop's price is
 * missing or zero — an unknown mid price must stay unknown, because reporting a
 * fabricated 0% impact on a thin two-hop route is exactly the failure this
 * whole thing exists to prevent.
 */
export function quoteRouteAtMidPrice(
  hops: RouteHop[],
  sqrtPriceX96ByPoolId: Record<string, ethers.BigNumberish | undefined>,
  amountInRaw: ethers.BigNumberish,
): ethers.BigNumber | null {
  let amount = ethers.BigNumber.from(amountInRaw);
  for (const hop of hops) {
    const raw = sqrtPriceX96ByPoolId[hop.poolId];
    if (raw === undefined || raw === null) return null;
    const sqrtP = ethers.BigNumber.from(raw);
    if (sqrtP.isZero()) return null;
    amount = midPriceOut(sqrtP, amount, hop.zeroForOne);
  }
  return amount;
}

/**
 * How much worse the actual fill is than the mid-price fill, in basis points.
 *
 * This is the TOTAL execution shortfall: it includes the LP fee of every hop as
 * well as depth-driven slippage, because that is what the buyer actually loses.
 * A two-hop bridged route through two 1% dynamic-fee pools therefore reads ~200 bps
 * at negligible size — that floor is real money, not measurement error.
 *
 * Returns null when the mid price could not be established. Null means UNKNOWN,
 * never "fine".
 */
export function priceImpactBps(
  midOutRaw: ethers.BigNumberish | null | undefined,
  actualOutRaw: ethers.BigNumberish,
): number | null {
  if (midOutRaw === null || midOutRaw === undefined) return null;
  const mid = ethers.BigNumber.from(midOutRaw);
  if (mid.lte(0)) return null;

  const actual = ethers.BigNumber.from(actualOutRaw);
  if (actual.gte(mid)) return 0;

  return mid.sub(actual).mul(10000).div(mid).toNumber();
}
