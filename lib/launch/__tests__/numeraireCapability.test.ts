import { describe, it, expect } from "vitest";
import { listNumeraires, listLiveNumeraires } from "../numeraires";
import { numeraireOptions } from "../numeraireCopy";
import { VERIFIED_NUMERAIRE_DECIMALS } from "../clankerConfig";

const CHAINS = [8453, 4663, 42161];

describe("numeraire capability model", () => {
  it("listLiveNumeraires returns only live entries, all of which are in the full list", () => {
    for (const cid of CHAINS) {
      const live = listLiveNumeraires(cid);
      const allAddrs = listNumeraires(cid).map((n) => n.address);
      expect(live.every((n) => n.status === "live")).toBe(true);
      expect(live.every((n) => allAddrs.includes(n.address))).toBe(true);
      expect(live.length).toBeLessThanOrEqual(allAddrs.length);
    }
  });

  it("the create-form picker offers only live numeraires", () => {
    for (const cid of CHAINS) {
      const optionAddrs = numeraireOptions(cid).map((o) => o.address.toLowerCase());
      const liveAddrs = listLiveNumeraires(cid).map((n) => n.address.toLowerCase());
      expect(optionAddrs.sort()).toEqual(liveAddrs.sort());
    }
  });
});

describe("verified numeraire decimals", () => {
  it("includes 18 (equities/WETH), 6 (USDG), and 8 (Base Coinbase stocks)", () => {
    expect(VERIFIED_NUMERAIRE_DECIMALS.has(18)).toBe(true);
    expect(VERIFIED_NUMERAIRE_DECIMALS.has(6)).toBe(true);
    expect(VERIFIED_NUMERAIRE_DECIMALS.has(8)).toBe(true);
  });
});
