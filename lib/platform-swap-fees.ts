/**
 * Platform swap-fee revenue (Stream B).
 *
 * Every launched token's pool sends its swap fee 100% to the platform treasury
 * (ADMIN_WALLET) as WETH (LP fees are a separate stream split among creator /
 * MINI buyback / Doppler — see lib/doppler-fee-revenue.ts). Verified on-chain:
 * the treasury receives WETH from Doppler fee contracts (RehypeDopplerHook-
 * Initializer et al.).
 *
 * Platform revenue therefore = cumulative WETH received by the treasury, valued
 * at the ETH price. We read the WETH inflows via Alchemy's getAssetTransfers
 * (indexed, a couple of paginated calls) rather than scanning raw logs.
 */

const WETH_ADDRESS = "0x4200000000000000000000000000000000000006";

function alchemyUrl(): string | null {
  const key = process.env.ALCHEMY_API_KEY;
  return key ? `https://base-mainnet.g.alchemy.com/v2/${key}` : null;
}

// ETH price: CoinGecko primary, Coinbase spot fallback (CoinGecko rate-limits).
async function getEthPriceUsd(): Promise<number> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      { next: { revalidate: 300 } },
    );
    if (res.ok) {
      const p = Number((await res.json())?.ethereum?.usd);
      if (p > 0) return p;
    }
  } catch {
    /* fall through */
  }
  try {
    const res = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot", {
      next: { revalidate: 300 },
    });
    if (res.ok) {
      const p = Number((await res.json())?.data?.amount);
      if (p > 0) return p;
    }
  } catch {
    /* give up */
  }
  return 0;
}

// Cumulative WETH received by the treasury, all-time (in whole WETH).
async function sumTreasuryWethInflows(url: string, treasury: string): Promise<number> {
  let total = 0;
  let pageKey: string | undefined;
  do {
    const params: Record<string, unknown> = {
      fromBlock: "0x0",
      toBlock: "latest",
      toAddress: treasury,
      contractAddresses: [WETH_ADDRESS],
      category: ["erc20"],
      withMetadata: false,
      excludeZeroValue: true,
      maxCount: "0x3e8", // 1000 per page
    };
    if (pageKey) params.pageKey = pageKey;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: 1,
        jsonrpc: "2.0",
        method: "alchemy_getAssetTransfers",
        params: [params],
      }),
    });
    if (!res.ok) throw new Error(`getAssetTransfers HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(`getAssetTransfers: ${JSON.stringify(json.error)}`);
    for (const t of json.result?.transfers ?? []) {
      total += Number(t.value) || 0;
    }
    pageKey = json.result?.pageKey;
  } while (pageKey);
  return total;
}

export type PlatformSwapFeeRevenue = { weth: number; usd: number };

/**
 * Returns the platform's cumulative swap-fee revenue (Stream B), or null when
 * it can't be measured (no treasury/Alchemy configured, or an RPC failure) so
 * callers can leave the previous value untouched rather than write a zero.
 */
export async function getPlatformSwapFeeRevenue(): Promise<PlatformSwapFeeRevenue | null> {
  const url = alchemyUrl();
  const treasury = (process.env.ADMIN_WALLET_ADDRESS || "").toLowerCase();
  if (!treasury || !url) return null;
  try {
    const [weth, price] = await Promise.all([
      sumTreasuryWethInflows(url, treasury),
      getEthPriceUsd(),
    ]);
    if (price <= 0) return null; // don't record USD off a broken price
    return { weth, usd: weth * price };
  } catch (err) {
    console.error("[platform-swap-fees] failed:", err);
    return null;
  }
}
