import { describe, it, expect } from "vitest";
import { getChain, SUPPORTED_CHAIN_IDS } from "@/lib/chains/registry";

/**
 * Admin cards linked every transaction to `https://basescan.org/tx/…`, hardcoded.
 * A Robinhood claim therefore opened Basescan, where the hash does not exist —
 * reported from production on a real claim tx.
 *
 * The registry has always carried a per-chain builder; the components simply did
 * not use it. These assertions pin the mapping so a copy-paste cannot quietly
 * send another chain's users to the wrong explorer.
 */
const HASH = "0xce39e516f0a2eed46ee44a2106deaf9083d2aac7e9a655021b9b1dc41c430893";
const ADDR = "0x886423daCFB981584499d010db8043aC1Ea9Db17";

describe("per-chain explorer URLs", () => {
  it("sends Robinhood to blockscout, not basescan", () => {
    const c = getChain(4663);
    expect(c.explorerTxUrl(HASH)).toBe(`https://robinhoodchain.blockscout.com/tx/${HASH}`);
    expect(c.explorerTxUrl(HASH)).not.toContain("basescan");
    expect(c.explorerAddressUrl(ADDR)).not.toContain("basescan");
  });

  it("keeps Base on basescan and Arbitrum on arbiscan", () => {
    expect(getChain(8453).explorerTxUrl(HASH)).toBe(`https://basescan.org/tx/${HASH}`);
    expect(getChain(42161).explorerTxUrl(HASH)).toBe(`https://arbiscan.io/tx/${HASH}`);
  });

  it("gives every supported chain a distinct, non-empty explorer host", () => {
    const hosts = SUPPORTED_CHAIN_IDS.map((id) => new URL(getChain(id).explorerTxUrl(HASH)).host);
    expect(new Set(hosts).size).toBe(SUPPORTED_CHAIN_IDS.length);
    for (const h of hosts) expect(h.length).toBeGreaterThan(0);
  });

  it("embeds the hash and address verbatim", () => {
    for (const id of SUPPORTED_CHAIN_IDS) {
      expect(getChain(id).explorerTxUrl(HASH)).toContain(HASH);
      expect(getChain(id).explorerAddressUrl(ADDR)).toContain(ADDR);
    }
  });
});
