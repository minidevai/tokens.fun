/**
 * Runtime preflight for a non-WETH numeraire, run just before an (irreversible)
 * launch. The allow-list decides ADMISSIBILITY at review time; this checks the
 * three things that can be true at review time and false at launch time:
 *
 *   1. decimals() still matches the registry — a wrong width silently mis-scales
 *      the launch tick (the USDG 10^12 failure), so a mismatch must fail closed.
 *   2. the token is not paused — a paused/halted quote asset makes the coin
 *      unbuyable and unsellable the moment it launches.
 *   3. the v4-twap numeraire's price/bridge pool is actually initialized on-chain.
 *
 * WETH short-circuits with zero reads, so the existing fleet is untouched. The
 * checks are injectable so the logic is unit-testable without a chain.
 */
import { createPublicClient, http, parseAbiItem } from "viem";
import { getChain } from "@/lib/chains/registry";
import { assertAllowedNumeraire, type Numeraire } from "./numeraires";

export interface NumeraireChecks {
  /** On-chain `decimals()`. */
  decimals(token: string): Promise<number>;
  /** `paused()` if the token exposes it; `null` when it has no such function. */
  isPaused(token: string): Promise<boolean | null>;
  /** Whether a v4 pool id is initialized (non-zero sqrtPrice). */
  poolInitialized(poolId: `0x${string}`): Promise<boolean>;
}

/** Default on-chain checks via the chain's registry RPC. */
export function createOnChainChecks(chainId: number): NumeraireChecks {
  const chain = getChain(chainId);
  const client = createPublicClient({ chain: chain.viemChain, transport: http(chain.rpcUrl) });
  return {
    decimals: (token) =>
      client.readContract({
        address: token as `0x${string}`,
        abi: [parseAbiItem("function decimals() view returns (uint8)")],
        functionName: "decimals",
      }) as Promise<number>,
    isPaused: async (token) => {
      try {
        return (await client.readContract({
          address: token as `0x${string}`,
          abi: [parseAbiItem("function paused() view returns (bool)")],
          functionName: "paused",
        })) as boolean;
      } catch {
        return null; // no paused() — not an error, just absent
      }
    },
    poolInitialized: async (poolId) => {
      try {
        const slot0 = (await client.readContract({
          address: chain.uniStateView as `0x${string}`,
          abi: [
            parseAbiItem(
              "function getSlot0(bytes32) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
            ),
          ],
          functionName: "getSlot0",
          args: [poolId],
        })) as readonly [bigint, number, number, number];
        return slot0[0] > BigInt(0);
      } catch {
        return false;
      }
    },
  };
}

/**
 * Throws a user-facing error if `address` cannot be safely used as the numeraire
 * on `chainId` right now. Resolves silently when it can. WETH is always usable.
 */
export async function assertNumeraireUsable(
  chainId: number,
  address: string,
  checks?: NumeraireChecks,
): Promise<Numeraire> {
  const numeraire = assertAllowedNumeraire(chainId, address); // throws if not allow-listed
  if (numeraire.symbol === "WETH") return numeraire;

  const c = checks ?? createOnChainChecks(chainId);

  let onChainDecimals: number;
  try {
    onChainDecimals = await c.decimals(numeraire.address);
  } catch {
    throw new Error(`Could not verify ${numeraire.symbol}; please try again shortly.`);
  }
  if (onChainDecimals !== numeraire.decimals) {
    throw new Error(
      `${numeraire.symbol} decimals changed (on-chain ${onChainDecimals}, expected ${numeraire.decimals}). ` +
        `Launch is blocked to avoid a mispriced pool.`,
    );
  }

  const paused = await c.isPaused(numeraire.address);
  if (paused === true) {
    throw new Error(`${numeraire.symbol} transfers are paused right now — launching against it is temporarily unavailable.`);
  }

  if (numeraire.priceSource.kind === "v4-twap") {
    const ok = await c.poolInitialized(numeraire.priceSource.poolId);
    if (!ok) {
      throw new Error(`${numeraire.symbol}'s liquidity pool is unavailable right now — please try again shortly.`);
    }
  }

  return numeraire;
}
