export type Role = "platform" | "creator" | "mini_buyback" | "referrer" | "gross" | "mini_owner";
export type FeeSource = "clanker_feelocker" | "doppler_collect" | "rehype_hook";

export interface FeeEventRow {
  chainId: number;
  txHash: string;
  logIndex: number;
  leg: number;
  blockNumber: bigint;
  blockTime: Date;
  tokenAddress: string | null;
  protocol: "clanker" | "doppler";
  source: FeeSource;
  role: Role;
  slotIndex: number | null;
  recipient: string;
  feeToken: string;
  amountRaw: bigint;
  decimals: number;
}

export interface FlowRow {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  kind: "deposit" | "claim";
  sender: string | null;
  feeOwner: string;
  feeToken: string;
  amountRaw: bigint;
}

export interface RecipientUpdate {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  locker: string;
  tokenAddress: string;
  rewardIndex: number;
  oldRecipient: string;
  newRecipient: string;
}
