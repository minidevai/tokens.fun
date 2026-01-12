import type { CardData } from "@/types/card";

/* -------------------------------------------------------------------------- */
/*                              Type Definitions                               */
/* -------------------------------------------------------------------------- */

export type TokenSortOption = "tx-h24" | "market-cap" | "deployed-at";
export type SortOption = "asc" | "desc";

export interface Leaderboard {
  id: string;
  name: string;
  symbol: string;
  image?: string;
  creator: {
    handle: string;
    avatar?: string;
    address: string;
  };
  priceChange: {
    h1: number;
    h6: number;
    h24: number;
  };
  volume: number;
  marketCap: number;
}

interface RawClankerToken {
  contract_address: string;
  name: string;
  symbol: string;
  img_url?: string;
  description?: string;
  deployed_at?: string;
  msg_sender: string;
  factory_address: string;
  tx_hash: string;
  warnings?: string[];
  pool_address?: string;
  type?: string; // 'clanker_v4', 'clanker_v3', etc.
  related?: {
    market?: {
      marketCap?: number;
      market_cap?: number;
      volume24h?: number;
      volume_h24?: number;
      volume_24h?: number;
      // Price change fields - API uses multiple naming conventions
      priceChangePercent24h?: number;
      priceChangePercent1h?: number;
      priceChangePercent6h?: number;
      priceChangeH24?: number;
      price_percent_h24?: number;
      price_percent_h1?: number;
      price_percent_h6?: number;
      holderCount?: number;
      holder_count?: number;
    };
    user?: {
      username?: string;
      pfp_url?: string;
    };
  };
}

/* -------------------------------------------------------------------------- */
/*                                   Utils                                     */
/* -------------------------------------------------------------------------- */

const formatMoney = (n: number | undefined): string => {
  if (n === undefined || n === null || isNaN(n)) return "$0";
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}k`;
  return `$${n.toFixed(2)}`;
};

/* -------------------------------------------------------------------------- */
/*                                  Mappers                                    */
/* -------------------------------------------------------------------------- */

export function mapToLeaderboard(t: RawClankerToken): Leaderboard {
  const market = t.related?.market;
  const user = t.related?.user;

  return {
    id: t.contract_address,
    name: t.name || "Unknown",
    symbol: t.symbol || "???",
    image: t.img_url || undefined,
    creator: {
      handle: user?.username || "anon",
      avatar: user?.pfp_url || undefined,
      address: t.msg_sender,
    },
    priceChange: {
      h1: market?.priceChangePercent1h ?? market?.price_percent_h1 ?? 0,
      h6: market?.priceChangePercent6h ?? market?.price_percent_h6 ?? 0,
      h24: market?.priceChangePercent24h ?? market?.priceChangeH24 ?? market?.price_percent_h24 ?? 0,
    },
    volume: market?.volume24h ?? market?.volume_h24 ?? market?.volume_24h ?? 0,
    marketCap: market?.marketCap ?? market?.market_cap ?? 0,
  };
}

export function mapToCardData(t: RawClankerToken, index: number = 0): CardData {
  const m = t.related?.market;
  const u = t.related?.user;
  const mcap = m?.marketCap ?? m?.market_cap ?? 0;
  const vol = m?.volume24h ?? m?.volume_h24 ?? m?.volume_24h ?? 0;
  // Use priceChangePercent24h first (same as coin details page)
  const change = m?.priceChangePercent24h ?? m?.priceChangeH24 ?? m?.price_percent_h24 ?? 0;

  return {
    id: t.contract_address,
    position: index + 1,
    appName: t.name || "Unknown Token",
    symbol: t.symbol || "TOKEN",
    tokenAddress: t.contract_address,
    poolAddress: t.pool_address,
    authorHandle: u?.username || t.symbol || "unknown",
    authorAvatar: u?.pfp_url || undefined,
    tokenImage: t.img_url || undefined,
    description: t.description || "No description provided.",
    stats: [
      { id: "mktcap", label: "MCAP", value: formatMoney(mcap) },
      { id: "24h", label: "24h Vol", value: formatMoney(vol) },
      {
        id: "24h△",
        label: "24h△",
        value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%`,
      },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/*                                  Fetchers                                   */
/* -------------------------------------------------------------------------- */

export async function getRawTokens(
  sortBy: TokenSortOption,
  sort: SortOption = "desc"
): Promise<RawClankerToken[]> {
  try {
    const res = await fetch(
      `https://www.clanker.world/api/tokens?sortBy=${sortBy}&sort=${sort}&limit=20&includeUser=true&includeMarket=true`,
      { next: { revalidate: 60 } }
    );
    if (!res.ok) return [];
    const json = await res.json();
    
    const allTokens: RawClankerToken[] = json.data || [];
    
    // Filter to only show clanker_v4 tokens
    const filtered = allTokens.filter(t => t.type === 'clanker_v4');
    
    return filtered.slice(0, 20);
  } catch (error) {
    console.error("Clanker Fetch Error:", error);
    return [];
  }
}

export async function getTokens(
  sortBy: TokenSortOption,
  sort: SortOption = "desc"
): Promise<CardData[]> {
  const raw = await getRawTokens(sortBy, sort);
  return raw.map((t, i) => mapToCardData(t, i));
}

export async function getLeaderboardData(
  sortBy: TokenSortOption
): Promise<Leaderboard[]> {
  const raw = await getRawTokens(sortBy);
  return raw.map(mapToLeaderboard);
}

export async function getTokenByAddress(
  address: string
): Promise<CardData | null> {
  if (!address) return null;
  try {
    const res = await fetch(
      `https://www.clanker.world/api/tokens?q=${address.toLowerCase()}&includeUser=true&includeMarket=true`,
      { next: { revalidate: 60 } }
    );

    if (!res.ok) return null;

    const json: { data: RawClankerToken[] } = await res.json();

    const token = json.data.find(
      (t) => t.contract_address.toLowerCase() === address.toLowerCase()
    );

    return token ? mapToCardData(token) : null;
  } catch (error) {
    console.error("Clanker Token Fetch Error:", error);
    return null;
  }
}
