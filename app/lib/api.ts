import type { CardData } from "@/types/card";
import type { Leaderboard } from "@/types/leaderboard";
import { db } from "@/db";
import { tokenApps } from "@/db/schema";
import { inArray, sql } from "drizzle-orm";

/* -------------------------------------------------------------------------- */
/*                              Type Definitions                               */
/* -------------------------------------------------------------------------- */

export type TokenSortOption = "tx-h24" | "tx-h24-agents" | "market-cap" | "deployed-at";
export type SortOption = "asc" | "desc";

interface RawClankerToken {
  contract_address: string;
  name: string;
  symbol: string;
  chain_id?: number;
  img_url?: string;
  description?: string;
  deployed_at?: string;
  msg_sender: string;
  factory_address: string;
  tx_hash: string;
  warnings?: string[];
  pool_address?: string;
  type?: string; // 'clanker_v4', 'clanker_v3', etc.
  extensions?: { fees?: { hook_address?: string } };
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
    token: {
      address: t.contract_address,
      symbol: t.symbol || "???",
      name: t.name || "Unknown",
      image: t.img_url || undefined,
      chainId: t.chain_id ?? 8453,
    },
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
    revenue: 0,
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
    chainId: t.chain_id ?? 8453,
    hookAddress: t.extensions?.fees?.hook_address,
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

// Fetch market data from DexScreener
export async function getMarketData(tokenAddress: string, live: boolean = false) {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    const res = await fetch(
      `${baseUrl}/api/market-data?tokenAddress=${tokenAddress}${live ? '&live=true' : ''}`,
      { cache: live ? 'no-store' : 'default' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Market data fetch error:", error);
    return null;
  }
}

// Fetch social profile data (avatar, display name) from Farcaster or Twitter
export async function getSocialProfile(farcasterUsername?: string, twitterHandle?: string) {
  if (!farcasterUsername && !twitterHandle) return null;
  
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    const params = new URLSearchParams();
    if (farcasterUsername) params.set('farcasterUsername', farcasterUsername);
    if (twitterHandle) params.set('twitterHandle', twitterHandle);
    
    const res = await fetch(
      `${baseUrl}/api/social-profile?${params.toString()}`,
      { next: { revalidate: 3600 } } // Cache for 1 hour
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch (error) {
    console.error("Social profile fetch error:", error);
    return null;
  }
}

export async function getOurTokens(
  limit: number = 20,
  isAgentToken?: boolean,
  sortBy: "volume" | "marketCap" | "revenue" | "recent" = "recent",
): Promise<CardData[]> {
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    const params = new URLSearchParams({ limit: String(limit), sortBy });
    if (isAgentToken !== undefined) {
      params.set('isAgentToken', String(isAgentToken));
    }
    const res = await fetch(
      `${baseUrl}/api/our-tokens?${params.toString()}`,
      { cache: "no-store" } // Always fetch fresh data
    );
    if (!res.ok) return [];
    const json = await res.json();
    
    const tokens = json.tokens || [];
    
    // Fetch market data and social profiles for all tokens in parallel
    const tokensWithData = await Promise.all(
      tokens.map(async (t: any, i: number) => {
        // Fetch market data and social profile in parallel
        const [market, socialProfile] = await Promise.all([
          getMarketData(t.tokenAddress),
          // Fetch social profile if we have a Farcaster or Twitter username
          (t.creatorFarcasterUsername || t.creatorTwitterHandle) 
            ? getSocialProfile(t.creatorFarcasterUsername, t.creatorTwitterHandle)
            : Promise.resolve(null),
        ]);
        
        const mcap = market?.marketCap || 0;
        const vol = market?.volume?.h24 || 0;
        const change = market?.priceChange?.h24 || 0;
        
        // Prefer the persisted avatar on the user row over a live social
        // fetch so a transient unavatar.io HEAD-probe failure can't mask a
        // known-good stored URL.
        const creatorAvatar = t.user?.avatarUrl || socialProfile?.avatarUrl || undefined;
        const farcasterAvatarUrl = socialProfile?.farcaster?.avatarUrl || undefined;
        const twitterAvatarUrl = socialProfile?.twitter?.avatarUrl || undefined;
        
        // Display handle: prefer Farcaster, then Twitter (no address fallback for cards)
        const displayHandle = t.creatorFarcasterUsername || t.creatorTwitterHandle || "";
        
        return {
          id: t.tokenAddress,
          position: i + 1,
          appName: t.name || "Unknown Token",
          symbol: t.symbol || "TOKEN",
          tokenAddress: t.tokenAddress,
          chainId: t.chainId ?? 8453,
          hookAddress: t.poolHook || undefined,
          poolAddress: t.poolId,
          authorHandle: displayHandle,
          authorAvatar: creatorAvatar,
          tokenImage: t.imageUrl || undefined,
          description: t.description || "No description provided.",
          stats: [
            { id: "mktcap", label: "MCAP", value: formatMoney(mcap) },
            { id: "24h", label: "24h Vol", value: formatMoney(vol) },
            { id: "24h△", label: "24h△", value: `${change > 0 ? "+" : ""}${change.toFixed(2)}%` },
          ],
          // Include raw market data for leaderboard
          marketData: market,
          // Include tokenAdmin for leaderboard creator address
          tokenAdmin: t.tokenAdmin,
          revenue: t.revenue || 0,
          // Creator social fields
          creatorFarcasterUsername: t.creatorFarcasterUsername,
          creatorTwitterHandle: t.creatorTwitterHandle,
          creatorAvatar: creatorAvatar,
          farcasterAvatarUrl,
          twitterAvatarUrl,
        };
      })
    );
    
    return tokensWithData;
  } catch (error) {
    console.error("Our Tokens Fetch Error:", error);
    return [];
  }
}

export async function getTokens(
  sortBy: TokenSortOption,
  sort: SortOption = "desc"
): Promise<CardData[]> {
  // Now fetches from our database only
  return getOurTokens(20);
}

export async function getLeaderboardData(
  sortBy: TokenSortOption
): Promise<Leaderboard[]> {
  const isAgentFilter = sortBy === "tx-h24-agents" ? true :
                        sortBy === "tx-h24" ? false : undefined;
  const dbSortBy =
    sortBy === "market-cap" ? "marketCap" :
    sortBy === "deployed-at" ? "revenue" :
    "volume";
  const tokens = await getOurTokens(100, isAgentFilter, dbSortBy);

  // Fan out each token into one row per attached app. A token with 2+ apps
  // produces 2+ leaderboard rows sharing the same token-level stats (token
  // economics are shared across its apps in v1; per-app revenue attribution
  // is a follow-up). Tokens with 0 rows in token_apps get a single synthetic
  // row derived from their legacy 1:1 fields so they still appear on the
  // board during the rollout window.
  const tokenAddresses = tokens
    .map((t: any) => (t.tokenAddress as string | undefined)?.toLowerCase())
    .filter((a): a is string => Boolean(a));

  let appsByTokenLower = new Map<
    string,
    Array<{
      id: string;
      name: string;
      imageUrl: string | null;
      isPrimary: boolean;
      sortOrder: number;
    }>
  >();
  if (tokenAddresses.length > 0) {
    try {
      const rows = await db
        .select({
          id: tokenApps.id,
          name: tokenApps.name,
          imageUrl: tokenApps.imageUrl,
          isPrimary: tokenApps.isPrimary,
          sortOrder: tokenApps.sortOrder,
          tokenAddressLower: sql<string>`lower(${tokenApps.tokenAddress})`,
        })
        .from(tokenApps)
        .where(
          inArray(
            sql`lower(${tokenApps.tokenAddress})`,
            tokenAddresses,
          ),
        )
        .orderBy(
          sql`${tokenApps.isPrimary} DESC`,
          sql`${tokenApps.sortOrder} ASC`,
          sql`${tokenApps.createdAt} ASC`,
        );
      for (const r of rows) {
        const list = appsByTokenLower.get(r.tokenAddressLower) ?? [];
        list.push(r);
        appsByTokenLower.set(r.tokenAddressLower, list);
      }
    } catch (err) {
      // If the table is missing or the query errors, fall back to
      // legacy-synthetic rows only. Leaderboard must not break.
      console.warn(
        "[leaderboard] token_apps batch query failed — falling back to per-token rows:",
        err,
      );
      appsByTokenLower = new Map();
    }
  }

  const out: Leaderboard[] = [];
  for (const t of tokens as any[]) {
    const tokenAddrLower = (t.tokenAddress as string | undefined)?.toLowerCase();
    const apps = tokenAddrLower
      ? appsByTokenLower.get(tokenAddrLower) ?? []
      : [];

    const baseTokenInfo = {
      address: t.tokenAddress,
      symbol: t.symbol || "???",
      name: t.appName,
      image: t.tokenImage as string | undefined,
      chainId: (t.chainId as number | undefined) ?? 8453,
    };
    const baseCreator = {
      handle: t.authorHandle || "anon",
      avatar: t.creatorAvatar || t.authorAvatar,
      address: t.tokenAdmin || t.tokenAddress || "",
    };
    const baseMetrics = {
      priceChange: {
        h1: t.marketData?.priceChange?.h1 || 0,
        h6: t.marketData?.priceChange?.h6 || 0,
        h24: t.marketData?.priceChange?.h24 || 0,
      },
      volume: t.marketData?.volume?.h24 || 0,
      marketCap: t.marketData?.marketCap || 0,
      revenue: t.revenue || 0,
    };

    if (apps.length === 0) {
      // Legacy synthetic row: the token IS the app for now.
      out.push({
        id: t.id,
        name: t.appName,
        symbol: t.symbol || "???",
        image: t.tokenImage,
        token: baseTokenInfo,
        creator: baseCreator,
        ...baseMetrics,
      });
    } else {
      for (const app of apps) {
        out.push({
          id: app.id,
          name: app.name,
          symbol: baseTokenInfo.symbol,
          image: app.imageUrl ?? t.tokenImage,
          token: baseTokenInfo,
          creator: baseCreator,
          ...baseMetrics,
        });
      }
    }
  }
  return out;
}

export async function getTokenByAddress(
  address: string
): Promise<CardData | null> {
  if (!address) return null;
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    const res = await fetch(
      `${baseUrl}/api/our-token?contractAddress=${address}`,
      { cache: "no-store" } // Always fetch fresh data
    );

    if (!res.ok) return null;

    const json = await res.json();
    if (!json.success || !json.data) return null;
    
    const t = json.data;
    
    // Display handle: prefer Farcaster, then Twitter (no address fallback)
    const displayHandle = t.creatorFarcasterUsername || t.creatorTwitterHandle || "";

    return {
      id: t.tokenAddress,
      position: 1,
      appName: t.name || "Unknown Token",
      symbol: t.symbol || "TOKEN",
      tokenAddress: t.tokenAddress,
      chainId: t.chainId ?? 8453,
      hookAddress: t.poolHook || undefined,
      poolAddress: t.poolId,
      authorHandle: displayHandle,
      authorAvatar: undefined,
      tokenImage: t.imageUrl || undefined,
      description: t.description || "No description provided.",
      stats: [
        { id: "mktcap", label: "MCAP", value: "—" },
        { id: "24h", label: "24h Vol", value: "—" },
        { id: "24h△", label: "24h△", value: "0.00%" },
      ],
      // Creator social fields
      creatorFarcasterUsername: t.creatorFarcasterUsername,
      creatorTwitterHandle: t.creatorTwitterHandle,
    };
  } catch (error) {
    console.error("Token Fetch Error:", error);
    return null;
  }
}
