import type { CardData } from "@/types/card";

// Chain IDs
const BASE_CHAIN_ID = 8453;
const MONAD_CHAIN_ID = 10143;

export interface ClankerToken {
  id: number;
  contract_address: string;
  pool_address: string;
  name: string;
  symbol: string;
  description: string;
  img_url: string | null;
  chain_id: number;
  deployed_at: string;
  pair: string;
  type: string;
  // Direct fields from API
  priceUsd?: number;
  starting_market_cap?: number; // in ETH
  related?: {
    user?: {
      pfp_url?: string;
      username?: string;
      display_name?: string;
    };
    market?: {
      marketCap?: number;
      volume24h?: number;
      priceChangePercent24h?: number;
      priceChangePercent1h?: number;
      priceChangePercent6h?: number;
    };
  };
}

export interface ClankerResponse {
  data: ClankerToken[];
  total: number;
  cursor?: string;
}

interface FetchTokensParams {
  chainId?: number;
  sortBy?: "market-cap" | "tx-h24" | "price-percent-h24" | "deployed-at";
  sort?: "asc" | "desc";
  limit?: number;
}

export async function fetchClankerTokens({
  chainId,
  sortBy = "tx-h24", // Use tx-h24 to get tokens with actual trading activity
  sort = "desc",
  limit = 10,
}: FetchTokensParams = {}): Promise<ClankerToken[]> {
  const params = new URLSearchParams({
    sortBy,
    sort,
    limit: String(Math.min(limit * 2, 20)), // Max 20 per Clanker API, fetch 2x for filtering
    includeMarket: "true",
    includeUser: "true",
  });

  if (chainId) {
    params.set("chainId", String(chainId));
  }

  // Use local API route to avoid CORS issues
  const res = await fetch(`/api/tokens?${params.toString()}`);

  if (!res.ok) {
    throw new Error(`Failed to fetch tokens: ${res.status}`);
  }

  const json: ClankerResponse = await res.json();
  
  // Filter to only show clanker_v4 tokens
  const filtered = json.data.filter(t => t.type === 'clanker_v4');
  
  return filtered.slice(0, limit);
}

export async function fetchBaseAndMonadTokens(limit = 8): Promise<ClankerToken[]> {
  // Fetch from both chains in parallel
  const [baseTokens, monadTokens] = await Promise.all([
    fetchClankerTokens({ chainId: BASE_CHAIN_ID, limit }),
    fetchClankerTokens({ chainId: MONAD_CHAIN_ID, limit }).catch(() => []),
  ]);

  // Merge and sort by market cap (use starting_market_cap as fallback)
  const all = [...baseTokens, ...monadTokens];
  all.sort((a, b) => {
    const mcA = a.related?.market?.marketCap ?? a.starting_market_cap ?? 0;
    const mcB = b.related?.market?.marketCap ?? b.starting_market_cap ?? 0;
    return mcB - mcA;
  });

  return all.slice(0, limit);
}

export async function fetchRecentTokens(limit = 8): Promise<ClankerToken[]> {
  // Fetch our deployed tokens from database with Clanker market data
  try {
    const res = await fetch(`/api/our-tokens?limit=${limit}`);
    
    if (!res.ok) {
      throw new Error("Failed to fetch our tokens");
    }

    const json = await res.json();
    
    // Transform our database tokens to ClankerToken format
    return json.tokens.map((token: any) => ({
      id: 0, // Not used
      contract_address: token.tokenAddress,
      name: token.name,
      symbol: token.symbol,
      description: token.description || `${token.symbol} token`,
      img_url: token.imageUrl,
      chain_id: BASE_CHAIN_ID,
      deployed_at: token.createdAt,
      pair: "WETH",
      type: "clanker",
      related: {
        market: token.marketData ? {
          marketCap: token.marketData.marketCap,
          volume24h: token.marketData.volume24h,
          priceChangePercent24h: token.marketData.priceChange24h,
        } : undefined,
      },
    }));
  } catch (error) {
    console.error("Error fetching our tokens, falling back to Clanker API:", error);
    // Fallback to original behavior if our API fails
    // fetchClankerTokens already filters for clanker_v4
    const [baseTokens, monadTokens] = await Promise.all([
      fetchClankerTokens({ chainId: BASE_CHAIN_ID, sortBy: "deployed-at", limit }),
      fetchClankerTokens({ chainId: MONAD_CHAIN_ID, sortBy: "deployed-at", limit }).catch(() => []),
    ]);

    const all = [...baseTokens, ...monadTokens];
    all.sort((a, b) => new Date(b.deployed_at).getTime() - new Date(a.deployed_at).getTime());

    return all.slice(0, limit);
  }
}

export async function fetchTokenByAddress(address: string): Promise<ClankerToken | null> {
  const params = new URLSearchParams({
    q: address,
    includeMarket: "true",
    includeUser: "true",
  });

  const res = await fetch(`/api/tokens?${params.toString()}`);

  if (!res.ok) {
    return null;
  }

  const json: ClankerResponse = await res.json();
  return json.data.find((t) => t.contract_address.toLowerCase() === address.toLowerCase()) ?? null;
}

function formatNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toFixed(2);
}

export function transformToCardData(tokens: ClankerToken[]): CardData[] {
  return tokens.map((token, index) => {
    const market = token.related?.market;
    const user = token.related?.user;

    // Market cap: prefer market.marketCap (USD), fallback to starting_market_cap (ETH)
    const marketCap = market?.marketCap ?? 0;
    const startingMcap = token.starting_market_cap ?? 0;
    const marketCapDisplay = marketCap > 0 
      ? `$${formatNumber(marketCap)}`
      : startingMcap > 0 
        ? `${startingMcap.toFixed(2)} ETH`
        : "—";

    // Volume and price change from market data
    const volume24h = market?.volume24h ?? 0;
    const priceChange = market?.priceChangePercent24h ?? 0;

    return {
      id: token.contract_address,
      position: index + 1,
      appName: token.name,
      symbol: token.symbol,
      tokenAddress: token.contract_address,
      poolAddress: token.pool_address,
      authorHandle: user?.username ?? `${token.contract_address.slice(0, 6)}...${token.contract_address.slice(-4)}`,
      authorAvatar: user?.pfp_url,
      tokenImage: token.img_url ?? undefined,
      description: token.description || `${token.symbol} token on ${token.chain_id === BASE_CHAIN_ID ? "Base" : "Monad"}`,
      stats: [
        {
          id: "mktcap",
          label: "MCAP",
          value: marketCapDisplay,
        },
        {
          id: "24h",
          label: "24h Vol",
          value: volume24h > 0 ? `$${formatNumber(volume24h)}` : "—",
        },
        {
          id: "24h△",
          label: "24h△",
          value: priceChange !== 0
            ? (priceChange >= 0 ? "+" : "") + priceChange.toFixed(2)
            : "0",
        },
      ],
    };
  });
}
