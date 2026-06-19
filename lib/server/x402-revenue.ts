// x402 agent revenue — total USDC received by the agent's 0xSplits contract.
//
// Every agent's x402 income is paid in USDC (Base) into its split address,
// which then distributes 80/10/10. So the agent's gross x402 earnings = the
// total USDC ever transferred INTO the split. We sum incoming USDC transfers
// via Alchemy's alchemy_getAssetTransfers (same RPC pattern as
// onchain-token-info.ts). USDC ≈ $1, so the summed token amount is the USD.

// USDC on Base.
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function rpcUrl(): string | null {
  const key = process.env.ALCHEMY_API_KEY;
  if (process.env.RPC_URL) return process.env.RPC_URL;
  if (key) return `https://base-mainnet.g.alchemy.com/v2/${key}`;
  return null;
}

interface Transfer {
  value?: number | null;
}

/**
 * Total x402 revenue (USD) the agent has earned, i.e. the sum of all USDC
 * transferred into its split contract. Returns 0 when there's no split, no
 * Alchemy key, or on any error (best-effort; revenue display must never throw).
 */
export async function getSplitRevenueUsd(
  splitAddress: string | null | undefined,
): Promise<number> {
  if (!splitAddress || !/^0x[0-9a-fA-F]{40}$/.test(splitAddress)) return 0;
  const url = rpcUrl();
  if (!url) return 0;

  let total = 0;
  let pageKey: string | undefined;
  try {
    // Cap pages defensively — 20 * 1000 transfers is far beyond any realistic
    // per-agent volume in this window, and bounds the RPC cost.
    for (let i = 0; i < 20; i++) {
      const params: Record<string, unknown> = {
        fromBlock: "0x0",
        toBlock: "latest",
        toAddress: splitAddress.toLowerCase(),
        contractAddresses: [USDC_BASE],
        category: ["erc20"],
        order: "asc",
        maxCount: "0x3e8", // 1000
        withMetadata: false,
        excludeZeroValue: true,
      };
      if (pageKey) params.pageKey = pageKey;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "alchemy_getAssetTransfers",
          params: [params],
        }),
        // Bounded-stale: the agent page is ISR (revalidate 60) anyway.
        next: { revalidate: 60 },
      });
      if (!res.ok) break;

      const data = (await res.json()) as {
        result?: { transfers?: Transfer[]; pageKey?: string };
      };
      for (const t of data.result?.transfers ?? []) {
        if (typeof t.value === "number" && Number.isFinite(t.value)) {
          total += t.value;
        }
      }
      pageKey = data.result?.pageKey;
      if (!pageKey) break;
    }
  } catch {
    return total;
  }
  return total;
}
