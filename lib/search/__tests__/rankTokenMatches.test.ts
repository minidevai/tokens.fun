import { describe, it, expect } from "vitest";
import { scoreTokenMatch, rankTokenMatches } from "../rankTokenMatches";

describe("scoreTokenMatch", () => {
  it("ranks exact symbol above exact name above prefix above substring", () => {
    const exactSym = scoreTokenMatch("osm", "Something", "OSM");
    const exactName = scoreTokenMatch("osmosis", "Osmosis", "XYZ");
    const prefix = scoreTokenMatch("osm", "Osmosis agent", "ABC");
    const substr = scoreTokenMatch("smo", "Cosmos", "ABC");
    expect(exactSym).toBeGreaterThan(exactName);
    expect(exactName).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(substr);
    expect(substr).toBeGreaterThan(0);
  });

  it("is case-insensitive", () => {
    expect(scoreTokenMatch("OSM", "osmosis", "osm")).toBe(1000);
    expect(scoreTokenMatch("osm", "OSMOSIS", "OSM")).toBe(1000);
  });

  it("matches a single character via prefix", () => {
    // "o" was the reported failing case — it should score, not return 0.
    expect(scoreTokenMatch("o", "Osmosis agent", "OSM")).toBeGreaterThan(0);
  });

  it("matches a word inside the name by prefix", () => {
    // "agent" is the second word of "Osmosis agent".
    expect(scoreTokenMatch("agent", "Osmosis agent", "OSM")).toBe(600);
  });

  it("gives a fuzzy subsequence match a nonzero-but-low score", () => {
    // "osms" is a subsequence of "osmosis" (gaps allowed) but not a substring.
    const sub = scoreTokenMatch("osms", "Osmosis", "XYZ");
    expect(sub).toBeGreaterThan(0);
    expect(sub).toBeLessThan(scoreTokenMatch("osm", "Osmosis", "XYZ"));
  });

  it("returns 0 for no match and for empty query", () => {
    expect(scoreTokenMatch("zzz", "Osmosis", "OSM")).toBe(0);
    expect(scoreTokenMatch("", "Osmosis", "OSM")).toBe(0);
  });
});

describe("rankTokenMatches", () => {
  it("puts the exact-symbol match first even when it's the oldest (last) row", () => {
    const rows = [
      { name: "Cosmonaut", symbol: "COSMO" }, // substring of 'osm'? 'osm' in 'cosmo'? yes → substr
      { name: "Osmosis agent", symbol: "OSM" }, // exact symbol
    ];
    const ranked = rankTokenMatches("osm", rows);
    expect(ranked[0].symbol).toBe("OSM");
  });

  it("keeps DB order (newest-first) as the tiebreak within a tier", () => {
    const rows = [
      { name: "Osmo One", symbol: "OSA" }, // name prefix 'osm'? 'osmo one' startsWith 'osm' → 700
      { name: "Osmo Two", symbol: "OSB" }, // also 700
    ];
    const ranked = rankTokenMatches("osm", rows);
    // Same tier → input order preserved.
    expect(ranked.map((r) => r.symbol)).toEqual(["OSA", "OSB"]);
  });
});
