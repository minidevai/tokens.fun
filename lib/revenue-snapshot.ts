import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import {
  DOPPLER_COLLECT_CACHE_TTL_MS,
  getGrossPendingPoolFees,
  mapPoolFeesToTokenSides,
  getEthPriceUsdForRefresh,
  getCollectedPoolFees,
  simulatePendingPoolFees,
} from "@/lib/doppler-fee-revenue";
import { defaultNumeraire, getNumeraire } from "@/lib/launch/numeraires";
import { quoteNumeraire, valueRawUsd, type NumeraireQuote } from "@/lib/launch/numerairePrice";

function toBigInt(value: string | null | undefined) {
  try {
    return BigInt(value || "0");
  } catch {
    return BigInt(0);
  }
}

/** Launched tokens are DERC20/Clanker ERC20s — always 18 decimals. */
const LAUNCHED_TOKEN_DECIMALS = 18;

/**
 * Sum two USD legs where either may be unknown. `null` means "we could not price
 * this", and it propagates: half a revenue figure on a money screen reads as a
 * complete one, which is the same class of silent wrongness as pricing a
 * numeraire at
 * the ETH rate.
 */
function addUsd(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : a + b;
}

/**
 * The numeraire this pool is actually paired against.
 *
 * A null `pairedToken` is a legacy row from before the column was populated —
 * every one of those pools is that chain's WETH. A NON-null value must be
 * allow-listed: an unknown address means unknown decimals AND unknown price, and
 * guessing either produces a silently wrong USD figure rather than an error.
 */
function resolveNumeraire(chainId: number, pairedToken: string | null) {
  if (!pairedToken) {
    try {
      return defaultNumeraire(chainId);
    } catch {
      return null;
    }
  }
  return getNumeraire(chainId, pairedToken);
}

async function refreshCollectedCache(
  id: string,
  { poolId, blockNumber }: { poolId?: string | null; blockNumber?: bigint | null },
) {
  const collected = await getCollectedPoolFees({ poolId, fromBlock: blockNumber ?? null });
  const fetchedAt = new Date();
  await db
    .update(deployedTokens)
    .set({
      dopplerCollectedFees0Raw: collected.collectedFees0Raw,
      dopplerCollectedFees1Raw: collected.collectedFees1Raw,
      dopplerCollectCount: collected.collectCount,
      dopplerLastCollectedAt: collected.lastCollectAt,
      dopplerFeeLastFetchedAt: fetchedAt,
    })
    .where(eq(deployedTokens.id, id));
  return { ...collected, fetchedAt };
}

export async function getRevenueSnapshot(contractAddress: string) {
  const rows = await db
    .select({
      tokenAddress: deployedTokens.tokenAddress,
      id: deployedTokens.id,
      pairedToken: deployedTokens.pairedToken,
      chainId: deployedTokens.chainId,
      poolId: deployedTokens.poolId,
      blockNumber: deployedTokens.blockNumber,
      poolHook: deployedTokens.poolHook,
      locker: deployedTokens.locker,
      feeType: deployedTokens.feeType,
      tokenAdmin: deployedTokens.tokenAdmin,
      cachedPriceUsd: deployedTokens.cachedPriceUsd,
      dopplerCollectedFees0Raw: deployedTokens.dopplerCollectedFees0Raw,
      dopplerCollectedFees1Raw: deployedTokens.dopplerCollectedFees1Raw,
      dopplerCollectedRevenueUsd: deployedTokens.dopplerCollectedRevenueUsd,
      dopplerCollectCount: deployedTokens.dopplerCollectCount,
      dopplerLastCollectedAt: deployedTokens.dopplerLastCollectedAt,
      dopplerFeeLastFetchedAt: deployedTokens.dopplerFeeLastFetchedAt,
    })
    .from(deployedTokens)
    .where(sql`LOWER(${deployedTokens.tokenAddress}) = LOWER(${contractAddress})`)
    .limit(1);

  if (rows.length === 0) {
    return null;
  }

  const token = rows[0];
  // Two independent sources (CoinGecko then Coinbase), shared with the refresh
  // cron. This path used to be CoinGecko-only, which silently returned 0 on a
  // single blip — and 0 now means "unpriceable" rather than a quiet $0.
  const ethPriceUsd = await getEthPriceUsdForRefresh();
  const tokenPriceUsd = Number(token.cachedPriceUsd || "0");

  // The non-token side of this pool is priced from the registry, NOT assumed to
  // be one ETH at 18 decimals. Both halves of that old assumption are wrong off
  // a WETH pair, and both fail silently.
  const numeraire = resolveNumeraire(token.chainId ?? 8453, token.pairedToken);
  const numeraireQuote: NumeraireQuote | null = numeraire
    ? await quoteNumeraire(numeraire, { ethPriceUsd })
    : null;
  const numeraireDecimals = numeraireQuote?.decimals ?? numeraire?.decimals ?? LAUNCHED_TOKEN_DECIMALS;
  const numeraireUsdPerUnit = numeraireQuote?.usdPerUnit ?? null;

  const valueToken = (raw: bigint) =>
    valueRawUsd(raw, LAUNCHED_TOKEN_DECIMALS, tokenPriceUsd) ?? 0;
  const valueNumeraire = (raw: bigint) =>
    valueRawUsd(raw, numeraireDecimals, numeraireUsdPerUnit);

  const hasZeroCollectedCache =
    (token.dopplerCollectedFees0Raw || "0") === "0" &&
    (token.dopplerCollectedFees1Raw || "0") === "0" &&
    (token.dopplerCollectCount || 0) === 0;
  const shouldRefreshCollected =
    Boolean(token.poolId) &&
    (
      !token.dopplerFeeLastFetchedAt ||
      Date.now() - token.dopplerFeeLastFetchedAt.getTime() > DOPPLER_COLLECT_CACHE_TTL_MS ||
      hasZeroCollectedCache
    );

  // Re-scan the chain for Collect events and cache ONLY the raw chain facts so
  // the TTL works. No USD/revenue column is ever written from here (fee_events
  // is the source of truth for platform revenue / referral earnings).
  const collectedSnapshot = shouldRefreshCollected
    ? await refreshCollectedCache(token.id, {
        poolId: token.poolId,
        blockNumber: token.blockNumber,
      })
    : {
        collectedFees0Raw: token.dopplerCollectedFees0Raw || "0",
        collectedFees1Raw: token.dopplerCollectedFees1Raw || "0",
        collectCount: token.dopplerCollectCount || 0,
        lastCollectAt: token.dopplerLastCollectedAt,
        fetchedAt: token.dopplerFeeLastFetchedAt,
      };

  const collectedFees = mapPoolFeesToTokenSides({
    tokenAddress: token.tokenAddress,
    pairedToken: token.pairedToken,
    fees0Raw: collectedSnapshot.collectedFees0Raw,
    fees1Raw: collectedSnapshot.collectedFees1Raw,
  });

  const pendingPoolFees = await simulatePendingPoolFees({
    poolId: token.poolId,
    locker: token.locker,
    poolHook: token.poolHook,
    tokenAdmin: token.tokenAdmin,
  });
  const grossPendingPoolFees = await getGrossPendingPoolFees({
    poolId: token.poolId,
    feeType: token.feeType,
  });

  const pendingFees = mapPoolFeesToTokenSides({
    tokenAddress: token.tokenAddress,
    pairedToken: token.pairedToken,
    fees0Raw: pendingPoolFees.fees0Raw,
    fees1Raw: pendingPoolFees.fees1Raw,
  });
  const grossPendingFees = mapPoolFeesToTokenSides({
    tokenAddress: token.tokenAddress,
    pairedToken: token.pairedToken,
    fees0Raw: grossPendingPoolFees.contractAddress
      ? grossPendingPoolFees.fees0Raw
      : pendingPoolFees.fees0Raw,
    fees1Raw: grossPendingPoolFees.contractAddress
      ? grossPendingPoolFees.fees1Raw
      : pendingPoolFees.fees1Raw,
  });
  const beneficiaryPendingFees = mapPoolFeesToTokenSides({
    tokenAddress: token.tokenAddress,
    pairedToken: token.pairedToken,
    fees0Raw: grossPendingPoolFees.contractAddress
      ? grossPendingPoolFees.beneficiaryFees0Raw
      : pendingPoolFees.fees0Raw,
    fees1Raw: grossPendingPoolFees.contractAddress
      ? grossPendingPoolFees.beneficiaryFees1Raw
      : pendingPoolFees.fees1Raw,
  });

  const collectedToken = toBigInt(collectedFees.tokenFeesRaw);
  const collectedNumeraire = toBigInt(collectedFees.numeraireFeesRaw);
  const pendingToken = toBigInt(pendingFees.tokenFeesRaw);
  const pendingNumeraire = toBigInt(pendingFees.numeraireFeesRaw);
  const grossPendingToken = toBigInt(grossPendingFees.tokenFeesRaw);
  const grossPendingNumeraire = toBigInt(grossPendingFees.numeraireFeesRaw);
  const beneficiaryPendingToken = toBigInt(beneficiaryPendingFees.tokenFeesRaw);
  const beneficiaryPendingNumeraire = toBigInt(beneficiaryPendingFees.numeraireFeesRaw);
  const totalToken = collectedToken + pendingToken;
  const totalNumeraire = collectedNumeraire + pendingNumeraire;
  const grossTotalToken = collectedToken + grossPendingToken;
  const grossTotalNumeraire = collectedNumeraire + grossPendingNumeraire;
  const claimableTotalToken = collectedToken + beneficiaryPendingToken;
  const claimableTotalNumeraire = collectedNumeraire + beneficiaryPendingNumeraire;

  const collectedTokenUsd = valueToken(collectedToken);
  const collectedNumeraireUsd = valueNumeraire(collectedNumeraire);
  const pendingTokenUsd = valueToken(pendingToken);
  const pendingNumeraireUsd = valueNumeraire(pendingNumeraire);
  const grossPendingTokenUsd = valueToken(grossPendingToken);
  const grossPendingNumeraireUsd = valueNumeraire(grossPendingNumeraire);
  const beneficiaryPendingTokenUsd = valueToken(beneficiaryPendingToken);
  const beneficiaryPendingNumeraireUsd = valueNumeraire(beneficiaryPendingNumeraire);
  const totalTokenUsd = collectedTokenUsd + pendingTokenUsd;
  const totalNumeraireUsd = addUsd(collectedNumeraireUsd, pendingNumeraireUsd);
  const grossTotalTokenUsd = collectedTokenUsd + grossPendingTokenUsd;
  const grossTotalNumeraireUsd = addUsd(collectedNumeraireUsd, grossPendingNumeraireUsd);
  const claimableTotalTokenUsd = collectedTokenUsd + beneficiaryPendingTokenUsd;
  const claimableTotalNumeraireUsd = addUsd(collectedNumeraireUsd, beneficiaryPendingNumeraireUsd);

  return {
    tokenAddress: token.tokenAddress,
    collectedSource: "chain-logs",
    prices: {
      tokenUsd: tokenPriceUsd,
      ethUsd: ethPriceUsd,
      // What the non-token side of this pool actually is, and how it was priced.
      // `priceUnavailable` means every `numeraireUsd`/`revenueUsd` below is null
      // on purpose — it is NOT zero revenue.
      numeraire: {
        address: numeraire?.address ?? token.pairedToken ?? null,
        symbol: numeraire?.symbol ?? null,
        decimals: numeraire ? numeraire.decimals : null,
        usdPerUnit: numeraireUsdPerUnit,
        priceSource: numeraireQuote?.method ?? null,
        priceUnavailable: numeraireUsdPerUnit === null,
      },
    },
    collected: {
      fees0Raw: collectedSnapshot.collectedFees0Raw,
      fees1Raw: collectedSnapshot.collectedFees1Raw,
      tokenFeesRaw: collectedFees.tokenFeesRaw,
      numeraireFeesRaw: collectedFees.numeraireFeesRaw,
      // Deprecated alias — see TokenSideFees.wethFeesRaw.
      wethFeesRaw: collectedFees.wethFeesRaw,
      tokenUsd: collectedTokenUsd,
      numeraireUsd: collectedNumeraireUsd,
      wethUsd: collectedNumeraireUsd,
      revenueUsd: addUsd(collectedTokenUsd, collectedNumeraireUsd),
      cachedRevenueUsd: token.dopplerCollectedRevenueUsd
        ? Number(token.dopplerCollectedRevenueUsd)
        : null,
      collectCount: collectedSnapshot.collectCount,
      lastCollectedAt: collectedSnapshot.lastCollectAt,
      lastFetchedAt: collectedSnapshot.fetchedAt,
    },
    pending: {
      fees0Raw: pendingPoolFees.fees0Raw,
      fees1Raw: pendingPoolFees.fees1Raw,
      tokenFeesRaw: pendingFees.tokenFeesRaw,
      numeraireFeesRaw: pendingFees.numeraireFeesRaw,
      wethFeesRaw: pendingFees.wethFeesRaw,
      tokenUsd: pendingTokenUsd,
      numeraireUsd: pendingNumeraireUsd,
      wethUsd: pendingNumeraireUsd,
      revenueUsd: addUsd(pendingTokenUsd, pendingNumeraireUsd),
      contractAddress: pendingPoolFees.contractAddress,
    },
    total: {
      tokenFeesRaw: totalToken.toString(),
      numeraireFeesRaw: totalNumeraire.toString(),
      wethFeesRaw: totalNumeraire.toString(),
      tokenUsd: totalTokenUsd,
      numeraireUsd: totalNumeraireUsd,
      wethUsd: totalNumeraireUsd,
      revenueUsd: addUsd(totalTokenUsd, totalNumeraireUsd),
    },
    claimable: {
      pending: {
        fees0Raw: grossPendingPoolFees.contractAddress
          ? grossPendingPoolFees.beneficiaryFees0Raw
          : pendingPoolFees.fees0Raw,
        fees1Raw: grossPendingPoolFees.contractAddress
          ? grossPendingPoolFees.beneficiaryFees1Raw
          : pendingPoolFees.fees1Raw,
        tokenFeesRaw: beneficiaryPendingFees.tokenFeesRaw,
        numeraireFeesRaw: beneficiaryPendingFees.numeraireFeesRaw,
        wethFeesRaw: beneficiaryPendingFees.wethFeesRaw,
        tokenUsd: beneficiaryPendingTokenUsd,
        numeraireUsd: beneficiaryPendingNumeraireUsd,
        wethUsd: beneficiaryPendingNumeraireUsd,
        revenueUsd: addUsd(beneficiaryPendingTokenUsd, beneficiaryPendingNumeraireUsd),
        contractAddress: grossPendingPoolFees.contractAddress || pendingPoolFees.contractAddress,
      },
      total: {
        tokenFeesRaw: claimableTotalToken.toString(),
        numeraireFeesRaw: claimableTotalNumeraire.toString(),
        wethFeesRaw: claimableTotalNumeraire.toString(),
        tokenUsd: claimableTotalTokenUsd,
        numeraireUsd: claimableTotalNumeraireUsd,
        wethUsd: claimableTotalNumeraireUsd,
        revenueUsd: addUsd(claimableTotalTokenUsd, claimableTotalNumeraireUsd),
      },
    },
    gross: {
      collected: {
        tokenFeesRaw: collectedFees.tokenFeesRaw,
        numeraireFeesRaw: collectedFees.numeraireFeesRaw,
        wethFeesRaw: collectedFees.wethFeesRaw,
        tokenUsd: collectedTokenUsd,
        numeraireUsd: collectedNumeraireUsd,
        wethUsd: collectedNumeraireUsd,
        revenueUsd: addUsd(collectedTokenUsd, collectedNumeraireUsd),
      },
      pending: {
        tokenFeesRaw: grossPendingFees.tokenFeesRaw,
        numeraireFeesRaw: grossPendingFees.numeraireFeesRaw,
        wethFeesRaw: grossPendingFees.wethFeesRaw,
        tokenUsd: grossPendingTokenUsd,
        numeraireUsd: grossPendingNumeraireUsd,
        wethUsd: grossPendingNumeraireUsd,
        revenueUsd: addUsd(grossPendingTokenUsd, grossPendingNumeraireUsd),
        contractAddress: grossPendingPoolFees.contractAddress,
        beneficiaryFees0Raw: grossPendingPoolFees.beneficiaryFees0Raw,
        beneficiaryFees1Raw: grossPendingPoolFees.beneficiaryFees1Raw,
        airlockOwnerFees0Raw: grossPendingPoolFees.airlockOwnerFees0Raw,
        airlockOwnerFees1Raw: grossPendingPoolFees.airlockOwnerFees1Raw,
      },
      total: {
        tokenFeesRaw: grossTotalToken.toString(),
        numeraireFeesRaw: grossTotalNumeraire.toString(),
        wethFeesRaw: grossTotalNumeraire.toString(),
        tokenUsd: grossTotalTokenUsd,
        numeraireUsd: grossTotalNumeraireUsd,
        wethUsd: grossTotalNumeraireUsd,
        revenueUsd: addUsd(grossTotalTokenUsd, grossTotalNumeraireUsd),
      },
    },
  };
}
