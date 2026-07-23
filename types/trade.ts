export interface SwapTokenInfo {
  address: string;
  symbol: string;
  name: string;
  imageUrl?: string;
  poolAddress?: string;
  /** Token's chain (8453 Base | 4663 Robinhood). Defaults to Base when absent. */
  chainId?: number;
}
