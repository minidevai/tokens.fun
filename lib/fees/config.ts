export const MINI_TOKEN = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
// MINI's Clanker reward recipient history on the legacy Base locker (RewardRecipientUpdated,
// blocks 38,675,864 and 38,688,625). Seeded because the first owner predates any update event.
export const MINI_KNOWN_OWNERS = [
  "0x749565c3e1e96d7944680e684e005ca20e0bdab3",
  "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61",
  "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090",
];
export const REORG_OVERLAP = BigInt(50);

export interface ClankerChainFeeConfig {
  chainId: number;
  feeLocker: string;
  lockers: string[]; // every LpLocker version our tokens use (lowercase)
  startBlock: bigint;
  chunkSize: bigint;
  confirmations: bigint;
}

export const CLANKER_FEE_CHAINS: ClankerChainFeeConfig[] = [
  {
    chainId: 4663,
    feeLocker: "0x88db2340be5991b2b5fca2baee39b5ce048cd70c",
    lockers: ["0x290f735f63824bb5836cde24a35f5103a5b5bc99", "0xe4910b09709423afafd995dd76d8a81cf9134a09"],
    startBlock: BigInt(4570738), // FeeLocker deploy
    chunkSize: BigInt(10000),
    confirmations: BigInt(30),
  },
  {
    chainId: 8453,
    feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"],
    startBlock: BigInt(31526701), // FeeLocker deploy (covers MINI from launch)
    chunkSize: BigInt(10000),
    confirmations: BigInt(30),
  },
  {
    chainId: 42161,
    feeLocker: "0x92c0dcbaba17b0f5f3a7537da82c0f80520e4df6",
    lockers: ["0xf3622742b1e446d92e45e22923ef11c2fcd55d68"],
    // First tokens.fun Arbitrum launch is 493,810,973. Reconciliation fails loudly if an
    // owner had earlier deposits here; if so, lower this to the FeeLocker deploy (356,369,358).
    startBlock: BigInt(493800000),
    chunkSize: BigInt(10000),
    confirmations: BigInt(120),
  },
];

export function getClankerFeeChain(chainId: number): ClankerChainFeeConfig {
  const c = CLANKER_FEE_CHAINS.find((x) => x.chainId === chainId);
  if (!c) throw new Error(`No Clanker fee config for chain ${chainId}`);
  return c;
}

export const LLAMA_CHAIN_KEY: Record<number, string> = { 8453: "base", 4663: "robinhood", 42161: "arbitrum" };

export function platformWallet(): string {
  const w = process.env.ADMIN_WALLET_ADDRESS;
  if (!w || !/^0x[0-9a-fA-F]{40}$/.test(w)) throw new Error("ADMIN_WALLET_ADDRESS missing or invalid");
  return w.toLowerCase();
}
