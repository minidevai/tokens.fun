/**
 * Holder data from a Blockscout explorer (used for chains Moralis doesn't index,
 * e.g. Robinhood 4663). Returns the SAME shape as the Moralis path in
 * app/api/holders/route.ts so the client (useTokenData) is chain-agnostic.
 *
 * Blockscout endpoints (v2):
 *   GET /tokens/{addr}          → { decimals, total_supply, holders_count }
 *   GET /tokens/{addr}/holders  → { items: [{ address: { hash, is_contract, metadata }, value }] }
 *
 * Percentages are computed from raw balance / total_supply (Blockscout doesn't
 * return them). Vault fields are left empty: locked-supply info comes from the
 * Clanker vault route (/api/vault-info), exactly as on Base Clanker tokens.
 */
export interface HolderRow {
  address: string;
  balance: string; // human-formatted (decimals applied)
  percentage: number;
  isContract: boolean;
  label: string | null;
  isVault: boolean;
}

export interface HoldersData {
  totalHolders: number;
  totalSupply: string;
  hasVault: boolean;
  vaultPercentage: number;
  vaultBalance: string;
  top10HoldersPercentage: string;
  holders: HolderRow[];
}

interface BlockscoutTokenInfo {
  decimals: string | null;
  total_supply: string | null;
  holders_count: string | null;
}

interface BlockscoutHolderItem {
  address: {
    hash: string;
    is_contract: boolean;
    metadata?: { tags?: { name?: string }[] } | null;
  };
  value: string; // raw balance
}

/** Basis-point-precision percentage of `value` relative to `total`, as a Number. */
function pctOf(value: bigint, total: bigint): number {
  if (total <= BigInt(0)) return 0;
  return Number((value * BigInt(1_000_000)) / total) / 10_000;
}

/** Format a raw integer balance with `decimals` places into a trimmed decimal string. */
function formatUnits(value: bigint, decimals: number): string {
  if (decimals <= 0) return value.toString();
  const s = value.toString().padStart(decimals + 1, "0");
  const int = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}

export async function fetchBlockscoutHolders(
  tokenAddress: string,
  apiBase: string,
): Promise<HoldersData> {
  const base = `${apiBase}/tokens/${tokenAddress}`;
  const [infoRes, holdersRes] = await Promise.all([
    fetch(base, { next: { revalidate: 60 } }),
    fetch(`${base}/holders`, { next: { revalidate: 60 } }),
  ]);

  if (!holdersRes.ok) {
    throw new Error(`Blockscout holders ${holdersRes.status}`);
  }

  const info: BlockscoutTokenInfo = infoRes.ok
    ? await infoRes.json()
    : { decimals: "18", total_supply: null, holders_count: null };
  const holdersJson: { items?: BlockscoutHolderItem[] } = await holdersRes.json();
  const items = holdersJson.items ?? [];

  const decimals = Number(info.decimals ?? "18");
  const totalSupplyRaw = BigInt(info.total_supply ?? "0");

  const rows: HolderRow[] = items.map((h) => {
    const value = BigInt(h.value || "0");
    return {
      address: h.address.hash,
      balance: formatUnits(value, decimals),
      percentage: Math.round(pctOf(value, totalSupplyRaw) * 100) / 100,
      isContract: h.address.is_contract,
      label: h.address.metadata?.tags?.[0]?.name ?? null,
      isVault: false,
    };
  });

  const top10Percentage = [...rows]
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 10)
    .reduce((sum, h) => sum + h.percentage, 0);

  return {
    totalHolders: Number(info.holders_count ?? rows.length),
    totalSupply: info.total_supply ?? "0", // raw, matching the Moralis path
    hasVault: false,
    vaultPercentage: 0,
    vaultBalance: "0",
    top10HoldersPercentage: top10Percentage.toFixed(2),
    holders: rows.slice(0, 20),
  };
}
