// "builder_bonus" is EarnKit's slot 3 (v2.5, 4-slot split only). It is neither
// platform revenue nor MINI buyback — see lib/fees/recipients.ts roleFor().
export type Role = "platform" | "creator" | "mini_buyback" | "referrer" | "gross" | "mini_owner" | "builder_bonus";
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
