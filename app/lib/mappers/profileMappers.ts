import type { CardData } from "@/types/card";
import type { TokenCardData } from "@/components/profile/TokenCard";
import type { AppCardData } from "@/components/profile/AppCard";

/**
 * Each token can have multiple apps (projects).
 * This groups CardData entries by tokenAddress and maps them into TokenCardData.
 *
 * If your DB already returns a nested apps[] per token, use mapSingleTokenToCardData instead.
 */
export function mapCardDataListToTokenCards(cards: CardData[]): TokenCardData[] {
  // Group by tokenAddress so multiple apps under the same token are merged
  const tokenMap = new Map<string, { card: CardData; apps: AppCardData[] }>();

  cards.forEach((card) => {
    const key = card.tokenAddress ?? card.id;

    if (!tokenMap.has(key)) {
      tokenMap.set(key, { card, apps: [] });
    }

    // Each CardData entry becomes one AppCardData inside its parent token
    tokenMap.get(key)!.apps.push(mapCardToAppData(card));
  });

  return Array.from(tokenMap.values()).map(({ card, apps }) =>
    mapCardToTokenData(card, apps)
  );
}

/**
 * Maps a single CardData into a TokenCardData with its apps injected separately.
 * Use this when you already have a grouped structure.
 */
export function mapCardToTokenData(
  card: CardData,
  apps: AppCardData[] = []
): TokenCardData {
  const mcapStat = card.stats?.find((s) => s.label === "Market Cap");
  const volStat  = card.stats?.find((s) => s.label === "Volume");
  const changeStat = card.stats?.find((s) => s.id === "24h△");
  const revStat  = card.stats?.find((s) => s.id === "revenue");

  return {
    tokenAddress: card.tokenAddress ?? card.id ?? "",
    tokenName:    card.appName   ?? "Unknown Token",
    tokenSymbol:  card.symbol    ?? "TOKEN",
    chainId:      card.chainId,
    tokenImage:   card.tokenImage,
    marketCap:    mcapStat?.value,
    volume24h:    volStat?.value,
    priceChange24h: changeStat?.value,
    revenue:      revStat?.value,
    poolAddress:  card.poolAddress,
    apps,
  };
}

/**
 * Maps a single CardData into an AppCardData.
 * Tweak the revenue/previewUrl fields to match your real app schema.
 */
export function mapCardToAppData(card: CardData): AppCardData {
  const revStat = card.stats?.find((s) => s.id === "revenue");

  return {
    id:          card.id ?? card.tokenAddress ?? Math.random().toString(36),
    appName:     card.appName ?? "Untitled App",
    description: card.description,
    revenue:     revStat?.value ?? "$0",
    // Replace with actual app URL from your DB when available
    previewUrl:  card.tokenAddress ? `/coin/${card.tokenAddress}` : undefined,
    isLocked:    false, // set to true based on membership logic
  };
}