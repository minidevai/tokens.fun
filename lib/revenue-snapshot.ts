import { sql } from "drizzle-orm";
import { db } from "@/db";
import { deployedTokens } from "@/db/schema";
import {
  DOPPLER_COLLECT_CACHE_TTL_MS,
  getGrossPendingPoolFees,
  mapPoolFeesToTokenSides,
  refreshSingleDopplerFeeRevenue,
  simulatePendingPoolFees,
} from "@/lib/doppler-fee-revenue";

function toBigInt(value: string | null | undefined) {
  try {
    return BigInt(value || "0");
  } catch {
    return BigInt(0);
  }
}

function weiToNumber(value: bigint) {
  return Number(value) / 1e18;
}

async function getEthPriceUsd() {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 300 } }
    );
    if (!res.ok) return 0;
    const data = await res.json();
    return Number(data?.ethereum?.usd) || 0;
  } catch {
    return 0;
  }
}

export async function getRevenueSnapshot(contractAddress: string) {
  const rows = await db
    .select({
      tokenAddress: deployedTokens.tokenAddress,
      id: deployedTokens.id,
      pairedToken: deployedTokens.pairedToken,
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
  const ethPriceUsd = await getEthPriceUsd();
  const tokenPriceUsd = Number(token.cachedPriceUsd || "0");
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

  const collectedSnapshot = shouldRefreshCollected
    ? await refreshSingleDopplerFeeRevenue({
        id: token.id,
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
  const collectedWeth = toBigInt(collectedFees.wethFeesRaw);
  const pendingToken = toBigInt(pendingFees.tokenFeesRaw);
  const pendingWeth = toBigInt(pendingFees.wethFeesRaw);
  const grossPendingToken = toBigInt(grossPendingFees.tokenFeesRaw);
  const grossPendingWeth = toBigInt(grossPendingFees.wethFeesRaw);
  const beneficiaryPendingToken = toBigInt(beneficiaryPendingFees.tokenFeesRaw);
  const beneficiaryPendingWeth = toBigInt(beneficiaryPendingFees.wethFeesRaw);
  const totalToken = collectedToken + pendingToken;
  const totalWeth = collectedWeth + pendingWeth;
  const grossTotalToken = collectedToken + grossPendingToken;
  const grossTotalWeth = collectedWeth + grossPendingWeth;
  const claimableTotalToken = collectedToken + beneficiaryPendingToken;
  const claimableTotalWeth = collectedWeth + beneficiaryPendingWeth;

  const collectedTokenUsd = weiToNumber(collectedToken) * tokenPriceUsd;
  const collectedWethUsd = weiToNumber(collectedWeth) * ethPriceUsd;
  const pendingTokenUsd = weiToNumber(pendingToken) * tokenPriceUsd;
  const pendingWethUsd = weiToNumber(pendingWeth) * ethPriceUsd;
  const grossPendingTokenUsd = weiToNumber(grossPendingToken) * tokenPriceUsd;
  const grossPendingWethUsd = weiToNumber(grossPendingWeth) * ethPriceUsd;
  const beneficiaryPendingTokenUsd = weiToNumber(beneficiaryPendingToken) * tokenPriceUsd;
  const beneficiaryPendingWethUsd = weiToNumber(beneficiaryPendingWeth) * ethPriceUsd;
  const totalTokenUsd = collectedTokenUsd + pendingTokenUsd;
  const totalWethUsd = collectedWethUsd + pendingWethUsd;
  const grossTotalTokenUsd = collectedTokenUsd + grossPendingTokenUsd;
  const grossTotalWethUsd = collectedWethUsd + grossPendingWethUsd;
  const claimableTotalTokenUsd = collectedTokenUsd + beneficiaryPendingTokenUsd;
  const claimableTotalWethUsd = collectedWethUsd + beneficiaryPendingWethUsd;

  return {
    tokenAddress: token.tokenAddress,
    collectedSource: "chain-logs",
    prices: {
      tokenUsd: tokenPriceUsd,
      ethUsd: ethPriceUsd,
    },
    collected: {
      fees0Raw: collectedSnapshot.collectedFees0Raw,
      fees1Raw: collectedSnapshot.collectedFees1Raw,
      tokenFeesRaw: collectedFees.tokenFeesRaw,
      wethFeesRaw: collectedFees.wethFeesRaw,
      tokenUsd: collectedTokenUsd,
      wethUsd: collectedWethUsd,
      revenueUsd: collectedTokenUsd + collectedWethUsd,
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
      wethFeesRaw: pendingFees.wethFeesRaw,
      tokenUsd: pendingTokenUsd,
      wethUsd: pendingWethUsd,
      revenueUsd: pendingTokenUsd + pendingWethUsd,
      contractAddress: pendingPoolFees.contractAddress,
    },
    total: {
      tokenFeesRaw: totalToken.toString(),
      wethFeesRaw: totalWeth.toString(),
      tokenUsd: totalTokenUsd,
      wethUsd: totalWethUsd,
      revenueUsd: totalTokenUsd + totalWethUsd,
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
        wethFeesRaw: beneficiaryPendingFees.wethFeesRaw,
        tokenUsd: beneficiaryPendingTokenUsd,
        wethUsd: beneficiaryPendingWethUsd,
        revenueUsd: beneficiaryPendingTokenUsd + beneficiaryPendingWethUsd,
        contractAddress: grossPendingPoolFees.contractAddress || pendingPoolFees.contractAddress,
      },
      total: {
        tokenFeesRaw: claimableTotalToken.toString(),
        wethFeesRaw: claimableTotalWeth.toString(),
        tokenUsd: claimableTotalTokenUsd,
        wethUsd: claimableTotalWethUsd,
        revenueUsd: claimableTotalTokenUsd + claimableTotalWethUsd,
      },
    },
    gross: {
      collected: {
        tokenFeesRaw: collectedFees.tokenFeesRaw,
        wethFeesRaw: collectedFees.wethFeesRaw,
        tokenUsd: collectedTokenUsd,
        wethUsd: collectedWethUsd,
        revenueUsd: collectedTokenUsd + collectedWethUsd,
      },
      pending: {
        tokenFeesRaw: grossPendingFees.tokenFeesRaw,
        wethFeesRaw: grossPendingFees.wethFeesRaw,
        tokenUsd: grossPendingTokenUsd,
        wethUsd: grossPendingWethUsd,
        revenueUsd: grossPendingTokenUsd + grossPendingWethUsd,
        contractAddress: grossPendingPoolFees.contractAddress,
        beneficiaryFees0Raw: grossPendingPoolFees.beneficiaryFees0Raw,
        beneficiaryFees1Raw: grossPendingPoolFees.beneficiaryFees1Raw,
        airlockOwnerFees0Raw: grossPendingPoolFees.airlockOwnerFees0Raw,
        airlockOwnerFees1Raw: grossPendingPoolFees.airlockOwnerFees1Raw,
      },
      total: {
        tokenFeesRaw: grossTotalToken.toString(),
        wethFeesRaw: grossTotalWeth.toString(),
        tokenUsd: grossTotalTokenUsd,
        wethUsd: grossTotalWethUsd,
        revenueUsd: grossTotalTokenUsd + grossTotalWethUsd,
      },
    },
  };
}
