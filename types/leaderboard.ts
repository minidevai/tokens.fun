/**
 * One entry on the leaderboard. Post-multi-app, each entry represents an APP,
 * not a token — a single token with 2+ attached apps produces 2+ rows.
 *
 * - `id` is the row's stable id (appId when backed by token_apps, token address
 *   otherwise). Used as React key + for navigation.
 * - `name` / `image` describe the APP displayed in the row.
 * - `token` describes the coin that app is linked to (same across rows when
 *   multiple apps share a token). `token.address` is what the coin page URL
 *   is keyed by.
 * - `creator` is the token's creator/builder, shared across that token's apps.
 * - `priceChange` / `volume` / `marketCap` / `revenue` are token-level metrics
 *   (v1 model: apps share token economics; per-app revenue is a follow-up).
 */
export interface Leaderboard {
  id: string;
  name: string;
  symbol: string;
  image?: string;
  token: {
    address: string;
    symbol: string;
    name: string;
    image?: string;
    chainId?: number; // drives the per-row chain badge (Base vs Robinhood)
  };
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
  revenue: number;
  // True when this token has a first-class `agents` row (an agent coin). Drives
  // the leaderboard row link: agent coins → /agent/[address], others → coin/app.
  isAgent?: boolean;
}
