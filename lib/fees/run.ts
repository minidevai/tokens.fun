import { createPublicClient, http } from "viem";
import { getChain, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";
import { CLANKER_FEE_CHAINS, earnkitSafeWallet, platformWallets } from "./config";
import { indexClankerChain, type IndexerClient } from "./clankerIndexer";
import { findCoverageGaps } from "./coverage";
import { reconcileChain } from "./reconcile";
import { pricePass } from "./pricePass";
import type { FetchLike } from "./pricing";
import { createDbFeeStore, type FeeStore } from "./store";

export interface RunReport {
  ok: boolean;
  coverageError?: string;
  chains: Array<{ chainId: number; ok: boolean; error?: string; result?: unknown }>;
  prices?: unknown;
  tokenCache?: number;
  pricesError?: string;
  tokenCacheError?: string;
  /** EARNKIT_SAFE is set but invalid: EarnKit coins aren't tracked this run; everything else is. */
  earnkitSafeError?: string;
}

/**
 * The indexer only ever talks to the dedicated server RPC for a chain. Public endpoints rate-limit
 * and cap getLogs ranges, so silently falling back to one (as chainTransport does for launches) would
 * turn a missing env var into flaky or partial backfills; fail the chain with the env var's name instead.
 */
const INDEXER_RPC_ENV: Record<number, string> = { 8453: "BASE_RPC_URL" };

const defaultClient = (chainId: number) => {
  const env = INDEXER_RPC_ENV[chainId];
  const url = env ? process.env[env] : undefined;
  if (!url) throw new Error(`chain ${chainId}: ${env ?? "RPC env var"} is not set; the fee indexer never uses a public RPC fallback`);
  return createPublicClient({ chain: getChain(chainId).viemChain, transport: http(url, { timeout: 60_000 }) }) as unknown as IndexerClient;
};

const defaultFetch: FetchLike = (url) => fetch(url, { signal: AbortSignal.timeout(20_000) });

export async function runFeeIndex(deps: { store?: FeeStore; clientFor?: (chainId: number) => IndexerClient; fetchFn?: FetchLike } = {}): Promise<RunReport> {
  const store = deps.store ?? createDbFeeStore();
  const clientFor = deps.clientFor ?? defaultClient;
  const platforms = platformWallets();
  const report: RunReport = { ok: true, chains: [] };
  // A typo in EARNKIT_SAFE must never stop all revenue indexing: logged, reported (the run fails),
  // and the chains index without EarnKit's Safe.
  let earnkitSafe: string | null = null;
  try {
    earnkitSafe = earnkitSafeWallet();
  } catch (err) {
    console.error("[fees]", (err as Error).message);
    report.ok = false;
    report.earnkitSafeError = (err as Error).message;
  }

  // A chain, FeeLocker or LP locker we launch on but don't index would otherwise read as zero revenue.
  // Reported (run fails) but the configured chains still index.
  try {
    const gaps = findCoverageGaps({ registry: SUPPORTED_CHAIN_IDS.map((id) => getChain(id)), feeChains: CLANKER_FEE_CHAINS, // Retired chains' coins stay in deployed_tokens but are out of scope.
      deployedLockers: (await store.listClankerLockers()).filter((d) => (SUPPORTED_CHAIN_IDS as readonly number[]).includes(d.chainId)),
    });
    if (gaps.length) {
      report.ok = false;
      report.coverageError = gaps.join("; ");
    }
  } catch (err) {
    report.ok = false;
    report.coverageError = (err as Error).message;
  }

  for (const cfg of CLANKER_FEE_CHAINS) {
    try {
      const client = clientFor(cfg.chainId);
      const result = await indexClankerChain(client, cfg, store, platforms, earnkitSafe);
      const rec = await reconcileChain(client, cfg, store, result.head);
      report.chains.push({ chainId: cfg.chainId, ok: true, result: { ...result, reconciled: rec.checked } });
    } catch (err) {
      report.ok = false;
      report.chains.push({ chainId: cfg.chainId, ok: false, error: (err as Error).message });
    }
  }
  try {
    report.prices = await pricePass(store, deps.fetchFn ?? defaultFetch);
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
