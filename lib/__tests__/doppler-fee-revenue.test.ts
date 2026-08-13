import { describe, expect, it, vi } from "vitest";

// `@/db` throws at import time without DATABASE_URL and doppler-fee-revenue
// imports it for the refresh cron. None of the pure functions under test touch
// the database, so stub the module rather than require a live connection string
// to run unit tests. (No production code was changed for this.)
vi.mock("@/db", () => ({ db: {} }));

import {
  getCollectEventContractCandidates,
  getCollectFeesContractCandidates,
  mapPoolFeesToTokenSides,
  resolveGrossPendingFees,
  revenueUsdFor,
  revenueUsdUpdateFields,
} from "@/lib/doppler-fee-revenue";

const WETH = "0x4200000000000000000000000000000000000006";
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const ETH_USD = 1883;
const NVDA_USD = 0.0000013;

/** ETH-priced 18-decimal quote — what every existing WETH pool uses. */
const WETH_QUOTE = { usdPerUnit: ETH_USD, decimals: 18 };
const NVDA_QUOTE = { usdPerUnit: NVDA_USD, decimals: 18 };
const USDC_QUOTE = { usdPerUnit: 1, decimals: 6 };

describe("mapPoolFeesToTokenSides", () => {
  it("treats the token as currency0 when it sorts before WETH", () => {
    const result = mapPoolFeesToTokenSides({
      tokenAddress: "0x1000000000000000000000000000000000000000",
      pairedToken: WETH,
      fees0Raw: "10",
      fees1Raw: "20",
    });

    expect(result).toEqual({
      tokenFeesRaw: "10",
      numeraireFeesRaw: "20",
      wethFeesRaw: "20",
      tokenIsCurrency0: true,
    });
  });

  it("treats the token as currency1 when it sorts after WETH", () => {
    const result = mapPoolFeesToTokenSides({
      tokenAddress: "0xf000000000000000000000000000000000000000",
      pairedToken: WETH,
      fees0Raw: "10",
      fees1Raw: "20",
    });

    expect(result).toEqual({
      tokenFeesRaw: "20",
      numeraireFeesRaw: "10",
      wethFeesRaw: "10",
      tokenIsCurrency0: false,
    });
  });

  it("orders against the ACTUAL numeraire, not against WETH", () => {
    // A token that sorts AFTER WETH but BEFORE NVDA: the WETH assumption and the
    // NVDA reality disagree about which side of the pool the token is on.
    const token = "0x5000000000000000000000000000000000000000";
    expect(token > WETH && token < NVDA).toBe(true);

    const againstMini = mapPoolFeesToTokenSides({
      tokenAddress: token,
      pairedToken: NVDA,
      fees0Raw: "10",
      fees1Raw: "20",
    });
    const againstWeth = mapPoolFeesToTokenSides({
      tokenAddress: token,
      pairedToken: WETH,
      fees0Raw: "10",
      fees1Raw: "20",
    });

    expect(againstMini.tokenIsCurrency0).toBe(true);
    expect(againstMini.tokenFeesRaw).toBe("10");
    expect(againstWeth.tokenIsCurrency0).toBe(false);
    expect(againstWeth.tokenFeesRaw).toBe("20");
  });

  it("keeps wethFeesRaw as an alias of numeraireFeesRaw (API consumers)", () => {
    const result = mapPoolFeesToTokenSides({
      tokenAddress: "0x1000000000000000000000000000000000000000",
      pairedToken: NVDA,
      fees0Raw: "10",
      fees1Raw: "20",
    });
    expect(result.wethFeesRaw).toBe(result.numeraireFeesRaw);
  });
});

describe("revenueUsdFor", () => {
  const token = (over: Partial<{ tokenAddress: string; pairedToken: string | null; cachedPriceUsd: string | null }> = {}) => ({
    tokenAddress: "0x1000000000000000000000000000000000000000",
    pairedToken: WETH as string | null,
    cachedPriceUsd: "0.5",
    ...over,
  });

  // ── regression: the existing WETH fleet must be byte-identical ────────────
  it("WETH pool, token is currency0 — matches the pre-numeraire formula exactly", () => {
    const fees0 = "3000000000000000000"; // 3 tokens
    const fees1 = "2000000000000000000"; // 2 WETH
    const legacy = 3 * 0.5 + 2 * ETH_USD;

    expect(revenueUsdFor(token(), fees0, fees1, WETH_QUOTE)).toBeCloseTo(legacy, 9);
  });

  it("WETH pool, token is currency1 — matches the pre-numeraire formula exactly", () => {
    const t = token({ tokenAddress: "0xf000000000000000000000000000000000000000" });
    const fees0 = "2000000000000000000"; // 2 WETH (token sorts after WETH)
    const fees1 = "3000000000000000000"; // 3 tokens
    const legacy = 3 * 0.5 + 2 * ETH_USD;

    expect(revenueUsdFor(t, fees0, fees1, WETH_QUOTE)).toBeCloseTo(legacy, 9);
  });

  it("defaults a null pairedToken to WETH ordering, as before", () => {
    const t = token({ pairedToken: null });
    expect(revenueUsdFor(t, "1000000000000000000", "1000000000000000000", WETH_QUOTE)).toBeCloseTo(
      0.5 + ETH_USD,
      9,
    );
  });

  // ── the MINI bug ──────────────────────────────────────────────────────────
  it("does NOT value a MINI-paired pool at the ETH price", () => {
    const t = token({ pairedToken: NVDA });
    // token 0x10.. sorts before MINI => token is currency0, MINI is currency1.
    const fees0 = "0";
    const fees1 = "1000000000000000000"; // 1 MINI

    const usd = revenueUsdFor(t, fees0, fees1, NVDA_QUOTE);
    expect(usd).toBeCloseTo(NVDA_USD, 12);

    const buggy = revenueUsdFor(t, fees0, fees1, WETH_QUOTE)!; // what today's code does
    expect(buggy / usd!).toBeGreaterThan(1e8); // ~1.4 billion times overstated
  });

  // ── decimals ──────────────────────────────────────────────────────────────
  it("uses the numeraire's real decimals (6-decimal numeraire)", () => {
    const t = token({ pairedToken: "0xa000000000000000000000000000000000000000" });
    // token 0x10.. < 0xa0.. => token is currency0, numeraire is currency1.
    const usd = revenueUsdFor(t, "0", "2000000", USDC_QUOTE);
    expect(usd).toBeCloseTo(2, 9);
    // The 18-decimal assumption would have produced ~2e-12.
    expect(usd).not.toBeCloseTo(2e-12, 12);
  });

  // ── boundaries ────────────────────────────────────────────────────────────
  it("returns 0 for zero fees", () => {
    expect(revenueUsdFor(token(), "0", "0", WETH_QUOTE)).toBe(0);
  });

  it("returns 0 for zero fees even when the numeraire price is unavailable", () => {
    expect(revenueUsdFor(token(), "0", "0", null)).toBe(0);
  });

  it("FAILS CLOSED (null) when the numeraire price is unavailable and fees exist", () => {
    expect(revenueUsdFor(token(), "0", "1000000000000000000", null)).toBeNull();
  });

  it("still returns null rather than counting only the token side", () => {
    // Half a number on a money screen is a wrong number.
    expect(revenueUsdFor(token(), "1000000000000000000", "1000000000000000000", null)).toBeNull();
  });

  it("treats a missing token price as $0 for the token side (unchanged)", () => {
    const t = token({ cachedPriceUsd: null });
    expect(revenueUsdFor(t, "1000000000000000000", "1000000000000000000", WETH_QUOTE)).toBeCloseTo(
      ETH_USD,
      9,
    );
  });
});

describe("getCollectEventContractCandidates", () => {
  it("returns a stable deduplicated list of Doppler event emitters", () => {
    const candidates = getCollectEventContractCandidates();

    expect(candidates.length).toBeGreaterThan(1);
    expect(new Set(candidates).size).toBe(candidates.length);
    expect(candidates).toContain("0xBDF938149ac6a781F94FAa0ed45E6A0e984c6544");
    expect(candidates).toContain("0xD59cE43E53D69F190E15d9822Fb4540dCcc91178");
  });
});

describe("getCollectFeesContractCandidates", () => {
  it("deduplicates configured addresses while preserving fallback options", () => {
    const candidates = getCollectFeesContractCandidates({
      locker: "0x1111111111111111111111111111111111111111",
      poolHook: "0x1111111111111111111111111111111111111111",
    });

    expect(candidates[0]).toBe("0x1111111111111111111111111111111111111111");
    expect(new Set(candidates).size).toBe(candidates.length);
    expect(candidates.length).toBeGreaterThan(1);
  });
});

describe("resolveGrossPendingFees", () => {
  it("uses the beneficiary + airlock breakdown when it is larger than the base fee fields", () => {
    const result = resolveGrossPendingFees({
      fees0: BigInt(0),
      fees1: BigInt(0),
      beneficiaryFees0: BigInt(10),
      beneficiaryFees1: BigInt(20),
      airlockOwnerFees0: BigInt(5),
      airlockOwnerFees1: BigInt(7),
    });

    expect(result).toEqual({
      grossFees0: BigInt(15),
      grossFees1: BigInt(27),
    });
  });

  it("keeps the base fee fields when they already exceed the breakdown sum", () => {
    const result = resolveGrossPendingFees({
      fees0: BigInt(100),
      fees1: BigInt(200),
      beneficiaryFees0: BigInt(10),
      beneficiaryFees1: BigInt(20),
      airlockOwnerFees0: BigInt(5),
      airlockOwnerFees1: BigInt(7),
    });

    expect(result).toEqual({
      grossFees0: BigInt(100),
      grossFees1: BigInt(200),
    });
  });
});

describe("revenueUsdUpdateFields", () => {
  it("writes a positive revenue figure", () => {
    expect(revenueUsdUpdateFields(12.5)).toEqual({ dopplerCollectedRevenueUsd: "12.5" });
  });

  it("clears the column for zero revenue (unchanged behaviour)", () => {
    expect(revenueUsdUpdateFields(0)).toEqual({ dopplerCollectedRevenueUsd: null });
  });

  it("OMITS the column when the numeraire is unpriceable, preserving the last known value", () => {
    // Same precedent as skipping the whole refresh on a missing ETH price:
    // don't overwrite a real number with a guess — and don't overwrite it with
    // null either, which would read as "$0 revenue".
    expect(revenueUsdUpdateFields(null)).toEqual({});
    expect("dopplerCollectedRevenueUsd" in revenueUsdUpdateFields(null)).toBe(false);
  });
});
