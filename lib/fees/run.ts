import { createPublicClient } from "viem";
import { getChain } from "@/lib/chains/registry";
import { chainTransport } from "@/lib/launch/chainRpc";
import { CLANKER_FEE_CHAINS, platformWallet } from "./config";
import { indexClankerChain, type IndexerClient } from "./clankerIndexer";
import { reconcileChain } from "./reconcile";
import { pricePass } from "./pricePass";
import type { FetchLike } from "./pricing";
import { createDbFeeStore, type FeeStore } from "./store";

export interface RunReport {
  ok: boolean;
  chains: Array<{ chainId: number; ok: boolean; error?: string; result?: unknown }>;
  prices?: unknown;
  tokenCache?: number;
  pricesError?: string;
  tokenCacheError?: string;
}

const defaultClient = (chainId: number) =>
  createPublicClient({ chain: getChain(chainId).viemChain, transport: chainTransport(chainId) }) as unknown as IndexerClient;

export async function runFeeIndex(deps: { store?: FeeStore; clientFor?: (chainId: number) => IndexerClient; fetchFn?: FetchLike } = {}): Promise<RunReport> {
  const store = deps.store ?? createDbFeeStore();
  const clientFor = deps.clientFor ?? defaultClient;
  const platform = platformWallet();
  const report: RunReport = { ok: true, chains: [] };

  for (const cfg of CLANKER_FEE_CHAINS) {
    try {
      const client = clientFor(cfg.chainId);
      const result = await indexClankerChain(client, cfg, store, platform);
      const rec = await reconcileChain(client, cfg, store, result.head);
      report.chains.push({ chainId: cfg.chainId, ok: true, result: { ...result, reconciled: rec.checked } });
    } catch (err) {
      report.ok = false;
      report.chains.push({ chainId: cfg.chainId, ok: false, error: (err as Error).message });
    }
  }
  try {
    report.prices = await pricePass(store, deps.fetchFn ?? ((url) => fetch(url)));
  } catch (err) {
    report.ok = false;
    report.pricesError = (err as Error).message;
  }
  try {
    report.tokenCache = await store.refreshTokenFeeCache();
  } catch (err) {
    report.ok = false;
    report.tokenCacheError = (err as Error).message;
  }
  return report;
}
