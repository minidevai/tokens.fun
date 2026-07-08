export interface SwapTokenInfo {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
  poolAddress?: string;
  /** Chain the token trades on (8453 Base, 42161 Arbitrum). Defaults to Base. */
  chainId?: number;
  /** Uniswap v4 pool hook address — required to build the pool key on Arbitrum/Clanker. */
  hookAddress?: string;
}
