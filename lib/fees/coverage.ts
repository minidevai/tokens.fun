import type { ClankerChainFeeConfig } from "./config";

/** The slice of lib/chains/registry ChainConfig that coverage needs. */
export interface RegistryChain { chainId: number; feeLocker: string; clankerLocker: string }

/**
 * Everything the indexer would silently miss, as human-readable problems (empty = fully covered):
 *  - a supported registry chain with no CLANKER_FEE_CHAINS entry;
 *  - a registry chain whose FeeLocker differs from cfg.feeLocker, or whose current LP locker
 *    (the one new launches deploy into) is not in cfg.lockers;
 *  - a locker recorded on a deployed Clanker token that its chain's cfg.lockers doesn't list.
 *
 * deployed_tokens.locker holds the Clanker LP locker (chain.clankerLocker), not the FeeLocker:
 * every writer (useClankerDeployment → save-deployment, buildSponsoredTokenRow, /api/v1/deploy)
 * stores registry.clankerLocker, despite the "Fee locker contract" comment in db/schema.ts.
 * So those values are compared against cfg.lockers.
 */
export function findCoverageGaps(input: {
  registry: RegistryChain[];
  feeChains: ClankerChainFeeConfig[];
  deployedLockers: Array<{ chainId: number; locker: string }>;
}): string[] {
  const gaps: string[] = [];
  const byChain = new Map(input.feeChains.map((c) => [c.chainId, c]));
  const lc = (s: string) => s.toLowerCase();

  for (const r of input.registry) {
    const cfg = byChain.get(r.chainId);
    if (!cfg) { gaps.push(`chain ${r.chainId} is a supported chain but has no CLANKER_FEE_CHAINS entry`); continue; }
    if (lc(r.feeLocker) !== lc(cfg.feeLocker)) gaps.push(`chain ${r.chainId}: registry feeLocker ${lc(r.feeLocker)} != fee config feeLocker ${lc(cfg.feeLocker)}`);
    if (!cfg.lockers.map(lc).includes(lc(r.clankerLocker))) gaps.push(`chain ${r.chainId}: registry clankerLocker ${lc(r.clankerLocker)} is not in fee config lockers`);
  }
  for (const d of input.deployedLockers) {
    const cfg = byChain.get(d.chainId);
    if (!cfg) gaps.push(`chain ${d.chainId}: deployed Clanker tokens use locker ${lc(d.locker)} but the chain has no CLANKER_FEE_CHAINS entry`);
    else if (!cfg.lockers.map(lc).includes(lc(d.locker))) gaps.push(`chain ${d.chainId}: deployed Clanker tokens use locker ${lc(d.locker)} which is not in fee config lockers`);
  }
  return gaps;
}
