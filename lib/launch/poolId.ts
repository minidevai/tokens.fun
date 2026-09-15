/**
 * Uniswap v4 PoolId resolution for a deployed token.
 *
 * Clanker pools don't persist a poolId in our DB (fee claiming is token-keyed, so
 * the column is often null — see the NVDAc launches, which saved poolHook +
 * pairedToken but no poolId). The id is deterministic from the pool key, so we
 * derive it on read rather than depending on a column that may be empty.
 *
 * `chartPoolIdFor` is what the coin/agent/app pages hand to the GeckoTerminal
 * embed: with a null column the embed got no pool address and rendered "Chart not
 * available", even though GeckoTerminal HAS the pool indexed (verified: the
 * TEST/NVDAc pool resolves by id on GeckoTerminal). `/api/pool-info` carries an
 * equivalent inline derivation (it needs the intermediate
 * currency0/currency1/fee/tickSpacing for the pool-key it returns too); the
 * fee-flag/ordering/tickSpacing rules here mirror it exactly, so the two agree on
 * which pool a coin trades in.
 */
import { keccak256, encodeAbiParameters, getAddress } from "viem";
import { getChain } from "@/lib/chains/registry";
import { getNumeraire } from "@/lib/launch/numeraires";

/** Uniswap v4 pool fee value that flags a hook-controlled (dynamic) pool. */
export const DYNAMIC_FEE_FLAG = 8388608; // 0x800000
/** Default tick spacing for Doppler/Clanker pools. */
export const DEFAULT_TICK_SPACING = 200;

/** PoolId = keccak256(abi.encode(currency0, currency1, fee, tickSpacing, hooks)). */
export function computePoolId(
  currency0: string,
  currency1: string,
  fee: number,
  tickSpacing: number,
  hooks: string,
): string {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "uint24" }, { type: "int24" }, { type: "address" }],
      [getAddress(currency0), getAddress(currency1), fee, tickSpacing, getAddress(hooks)],
    ),
  );
}

/** The token fields needed to resolve/derive a poolId. Subset of deployed_tokens. */
export interface PoolIdTokenFields {
  tokenAddress: string;
  poolId?: string | null;
  poolHook?: string | null;
  protocol?: string | null;
  feeType?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  feeConfig?: any;
}

/**
 * The token's poolId: the stored column when present, else derived from the pool
 * key (coin + paired numeraire + hook + fee flag + tickSpacing). Returns null
 * only when neither is available (no stored id and no hook to derive from).
 *
 * `pairedTokenAddress` must be the RESOLVED (allow-listed) numeraire address, not
 * the raw column — the caller gates that.
 */
export function resolveTokenPoolId(
  token: PoolIdTokenFields,
  pairedTokenAddress: string,
): string | null {
  if (token.poolId) return token.poolId;
  if (!token.poolHook) return null;

  const feeConfig = token.feeConfig as
    | { staticFee?: number; fee?: number; tickSpacing?: number; dynamicFee?: boolean; hookControlled?: boolean }
    | null
    | undefined;

  // Every Clanker v4 pool is hook-controlled → the PoolKey uses Uniswap's
  // dynamic-fee flag regardless of whether the fee RATE is static or dynamic. The
  // rate model lives in `feeType`, not the pool fee flag.
  const isRehype =
    token.feeType === "rehype" || !!feeConfig?.dynamicFee || !!feeConfig?.hookControlled;
  const isClankerHookPool = token.protocol === "clanker";
  const isDynamicFee =
    isClankerHookPool || isRehype || (token.feeType === "dynamic" && !feeConfig?.staticFee);
  const fee = isDynamicFee ? DYNAMIC_FEE_FLAG : (feeConfig?.staticFee ?? feeConfig?.fee ?? 10000);

  const a = token.tokenAddress.toLowerCase();
  const b = pairedTokenAddress.toLowerCase();
  const [currency0, currency1] = a < b ? [a, b] : [b, a];
  const tickSpacing = feeConfig?.tickSpacing ?? DEFAULT_TICK_SPACING;

  try {
    return computePoolId(currency0, currency1, fee, tickSpacing, token.poolHook);
  } catch {
    return null;
  }
}

/**
 * The poolId to hand a chart embed for `token` on `chainId`: the stored column
 * when present, else derived from the pool key. Resolves the paired-token address
 * the same way pool-info does — the allow-listed numeraire when recognised, else
 * the stored column, else the chain's WETH (the legacy default) — so a coin with
 * a null poolId column still gets a valid pool address instead of a blank chart.
 */
export function chartPoolIdFor(
  token: PoolIdTokenFields & { pairedToken?: string | null },
  chainId: number,
): string | null {
  if (token.poolId) return token.poolId;
  const pairedAddress =
    getNumeraire(chainId, token.pairedToken)?.address ??
    token.pairedToken ??
    getChain(chainId).weth;
  return resolveTokenPoolId(token, pairedAddress);
}
