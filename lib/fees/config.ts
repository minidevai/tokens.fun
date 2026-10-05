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

/**
 * Per-chain log-range override: FEE_INDEX_CHUNK_SIZE_<chainId> (positive integer). Lets a backfill
 * shrink ranges for an RPC with a tighter getLogs limit without a code change. Empty = unset;
 * anything else invalid throws so a typo can't silently fall back to the default.
 */
export function resolveChunkSize(chainId: number, dflt: bigint, env: Record<string, string | undefined> = process.env): bigint {
  const name = `FEE_INDEX_CHUNK_SIZE_${chainId}`;
  const raw = env[name];
  if (raw === undefined || raw === "") return dflt;
  if (!/^[1-9][0-9]*$/.test(raw)) throw new Error(`${name} must be a positive integer, got "${raw}"`);
  return BigInt(raw);
}

export const CLANKER_FEE_CHAINS: ClankerChainFeeConfig[] = [
  {
    chainId: 4663,
    feeLocker: "0x88db2340be5991b2b5fca2baee39b5ce048cd70c",
    lockers: ["0x290f735f63824bb5836cde24a35f5103a5b5bc99", "0xe4910b09709423afafd995dd76d8a81cf9134a09"],
    startBlock: BigInt(4570738), // FeeLocker deploy
    chunkSize: resolveChunkSize(4663, BigInt(10000)),
    confirmations: BigInt(30),
  },
  {
    chainId: 8453,
    feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"],
    startBlock: BigInt(31526701), // FeeLocker deploy (covers MINI from launch)
    chunkSize: resolveChunkSize(8453, BigInt(10000)),
    confirmations: BigInt(30),
  },
  {
    chainId: 42161,
    feeLocker: "0x92c0dcbaba17b0f5f3a7537da82c0f80520e4df6",
    lockers: ["0xf3622742b1e446d92e45e22923ef11c2fcd55d68"],
    // Earliest platform-wallet deposit on this FeeLocker is block 493,691,933 (a launch that
    // predates the first deployed_tokens row at 493,810,973). Verified 2026-10-02 with one
    // owner-filtered getLogs over the FeeLocker's whole life (356,369,358 → head): 3 deposits.
    // If reconciliation ever fails here again, lower this AND delete this chain's
    // fee_index_cursor rows (chain_id = 42161); otherwise the indexer resumes from the cursor.
    startBlock: BigInt(493600000),
    chunkSize: resolveChunkSize(42161, BigInt(10000)),
    confirmations: BigInt(120),
  },
];

export function getClankerFeeChain(chainId: number): ClankerChainFeeConfig {
  const c = CLANKER_FEE_CHAINS.find((x) => x.chainId === chainId);
  if (!c) throw new Error(`No Clanker fee config for chain ${chainId}`);
  return c;
}

export const LLAMA_CHAIN_KEY: Record<number, string> = { 8453: "base", 4663: "robinhood", 42161: "arbitrum" };

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/** The primary platform wallet (ADMIN_WALLET_ADDRESS), lowercased. */
export function platformWallet(): string {
  const w = process.env.ADMIN_WALLET_ADDRESS;
  if (!w || !ADDRESS_RE.test(w)) throw new Error("ADMIN_WALLET_ADDRESS missing or invalid");
  return w.toLowerCase();
}

/**
 * Every wallet that counts as "platform" for slot-0 tracking: the primary plus any previous or
 * additional wallets in PLATFORM_WALLETS_EXTRA (comma-separated). When the platform wallet rotates,
 * add the new one here (or keep the old one here after changing ADMIN_WALLET_ADDRESS) so tokens
 * launched under either keep being tracked. Lowercased, deduped, primary first; invalid entries throw.
 */
export function platformWallets(): string[] {
  const extra = (process.env.PLATFORM_WALLETS_EXTRA ?? "").split(",").map((w) => w.trim()).filter(Boolean);
  for (const w of extra) if (!ADDRESS_RE.test(w)) throw new Error(`PLATFORM_WALLETS_EXTRA contains an invalid address: "${w}"`);
  return Array.from(new Set([platformWallet(), ...extra.map((w) => w.toLowerCase())]));
}

/**
 * EarnKit's Safe (EARNKIT_SAFE), lowercased. Deliberately NOT part of platformWallets(): that set is
 * the unconditional slot-0 platform match for every token, and the lockers are shared by every
 * Clanker deploy, so anyone could put the Safe in slot 0 of an unrelated token. The Safe counts as
 * "platform" only for tokens whose deployed_tokens.source is 'earnkit' — callers must check that
 * themselves (see isTrackedToken's earnkitSafe param) before using this. Returns null when unset
 * (the fee indexer must keep working before EarnKit's wallets are provisioned); throws on an
 * invalid, non-empty value.
 */
export function earnkitSafeWallet(): string | null {
  const w = process.env.EARNKIT_SAFE;
  if (!w) return null;
  if (!ADDRESS_RE.test(w)) throw new Error("EARNKIT_SAFE is set but invalid");
  return w.toLowerCase();
}
