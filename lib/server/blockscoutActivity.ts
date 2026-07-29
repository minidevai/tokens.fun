/**
 * Activity (recent swaps) for chains GeckoTerminal doesn't serve a trades feed for
 * (Robinhood). Sourced from Blockscout token transfers — the same provider we use
 * for holders. GeckoTerminal indexes Robinhood price/OHLCV but returns an empty
 * /trades list, so the coin page's Activity tab needs this fallback.
 *
 * Blockscout gives raw ERC-20 transfers, not classified swaps. We approximate:
 *   wallet → contract  = SELL (trader sends tokens into the pool)
 *   contract → wallet  = BUY  (trader receives tokens out of the pool)
 * and skip mints (from 0x0), contract↔contract (LP/fee routing) and wallet↔wallet
 * (plain transfers, not trades). Precise V4 swap-event decoding is a follow-up.
 */
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

interface BlockscoutParty {
  hash: string;
  is_contract?: boolean;
}
export interface BlockscoutTransfer {
  transaction_hash?: string;
  tx_hash?: string;
  timestamp?: string;
  total?: { value?: string; decimals?: string | number } | null;
  from?: BlockscoutParty | null;
  to?: BlockscoutParty | null;
}

/** The trade shape the coin page (useTokenData) already consumes. */
export interface ActivityTrade {
  txHash: string;
  from: string;
  type: "buy" | "sell";
  tokenAmount: string;
  volumeUsd: string;
  ethAmount: string;
  priceUsd: string;
  timestamp: string;
}

function humanAmount(value: string | undefined, decimals: string | number | undefined): number {
  if (!value) return 0;
  const d = typeof decimals === "string" ? parseInt(decimals, 10) : decimals ?? 18;
  const n = Number(value) / 10 ** (Number.isFinite(d) ? d : 18);
  return Number.isFinite(n) ? n : 0;
}

export function mapBlockscoutTransfersToTrades(
  transfers: BlockscoutTransfer[],
  priceUsd: number | null,
  limit = 20,
): ActivityTrade[] {
  const out: ActivityTrade[] = [];
  for (const t of transfers) {
    const fromHash = t.from?.hash;
    const toHash = t.to?.hash;
    if (!fromHash || !toHash) continue;
    if (fromHash.toLowerCase() === ZERO_ADDRESS) continue; // mint — not a trade

    const fromContract = !!t.from?.is_contract;
    const toContract = !!t.to?.is_contract;

    let type: "buy" | "sell";
    let trader: string;
    if (fromContract && !toContract) {
      type = "buy"; // tokens leave the pool to a wallet
      trader = toHash;
    } else if (!fromContract && toContract) {
      type = "sell"; // wallet sends tokens into the pool
      trader = fromHash;
    } else {
      continue; // contract↔contract (LP/fee) or wallet↔wallet (plain transfer)
    }

    const tokenAmount = humanAmount(t.total?.value, t.total?.decimals);
    const volumeUsd = priceUsd != null ? (tokenAmount * priceUsd).toFixed(2) : "0";

    out.push({
      txHash: t.transaction_hash || t.tx_hash || "",
      from: trader,
      type,
      tokenAmount: String(tokenAmount),
      volumeUsd,
      ethAmount: "0",
      priceUsd: priceUsd != null ? String(priceUsd) : "0",
      timestamp: t.timestamp || "",
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Fetch recent activity for a token from Blockscout and map it to trade rows. */
export async function fetchBlockscoutActivity(
  tokenAddress: string,
  apiBase: string,
  priceUsd: number | null,
  limit = 20,
): Promise<ActivityTrade[]> {
  const url = `${apiBase}/tokens/${tokenAddress}/transfers`;
  const res = await fetch(url, { next: { revalidate: 30 } });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { items?: BlockscoutTransfer[] } | null;
  if (!data?.items?.length) return [];
  return mapBlockscoutTransfersToTrades(data.items, priceUsd, limit);
}
