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

/** Base only since v3 (2026-10-28): Robinhood and Arbitrum coins were retired and are no longer indexed. */
export const CLANKER_FEE_CHAINS: ClankerChainFeeConfig[] = [
  {
    chainId: 8453,
    feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"],
    startBlock: BigInt(31526701), // FeeLocker deploy (covers MINI from launch)
    chunkSize: resolveChunkSize(8453, BigInt(10000)),
    confirmations: BigInt(30),
  },
];

export function getClankerFeeChain(chainId: number): ClankerChainFeeConfig {
  const c = CLANKER_FEE_CHAINS.find((x) => x.chainId === chainId);
  if (!c) throw new Error(`No Clanker fee config for chain ${chainId}`);
  return c;
}

export const LLAMA_CHAIN_KEY: Record<number, string> = { 8453: "base" };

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
