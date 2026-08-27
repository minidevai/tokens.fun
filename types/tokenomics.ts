export interface Tokenomics {
  devBuy: string;
  vaulted: string;
  unlockDate: string;
  fullyVested: string;
  warnings: {
    status: "ok" | "warning";
    label: string;
  };
  startingMarketCap: string;
}