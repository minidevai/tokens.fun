import { describe, it, expect } from "vitest";
import {
  claimFeeTokensFor,
  buildClaimableBalances,
  formatClaimable,
  totalClaimableIsZero,
  type ClaimableBalance,
} from "../clankerClaimable";
import { WETH_ROBINHOOD, NVDA_ROBINHOOD, USDG_ROBINHOOD, getNumeraire } from "../numeraires";

const BASE = 4663; // Robinhood — the only chain with non-WETH numeraires
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

const weth = getNumeraire(BASE, WETH_ROBINHOOD)!;
const mini = getNumeraire(BASE, NVDA_ROBINHOOD)!;

describe("claimFeeTokensFor — which locker buckets the admin page must read", () => {
  // Each extra fee token is an extra metered RPC read per recipient, so this set
  // must stay minimal: the chain's WETH plus the coin's own numeraire, nothing more.
  it("is WETH alone for a WETH-paired coin, so cost is unchanged", () => {
    expect(claimFeeTokensFor(BASE, WETH_ROBINHOOD)).toEqual([WETH_ROBINHOOD]);
  });

  it("is WETH alone when the coin has no recorded pair (legacy rows)", () => {
    expect(claimFeeTokensFor(BASE, null)).toEqual([WETH_ROBINHOOD]);
    expect(claimFeeTokensFor(BASE, undefined)).toEqual([WETH_ROBINHOOD]);
    expect(claimFeeTokensFor(BASE, "")).toEqual([WETH_ROBINHOOD]);
  });

  it("adds NVDA for a NVDA-paired coin, WETH first", () => {
    // WETH first because a recipient's WETH bucket is the common case and we want
    // it rendered first regardless of which coin's admin page you are on.
    expect(claimFeeTokensFor(BASE, NVDA_ROBINHOOD)).toEqual([WETH_ROBINHOOD, NVDA_ROBINHOOD]);
  });

  it("accepts a checksummed pair address", () => {
    expect(claimFeeTokensFor(BASE, "0xD0601CE157DB5BDC3162BBAC2A2C8AF5320D9EEC")).toEqual([
      WETH_ROBINHOOD,
      NVDA_ROBINHOOD,
    ]);
  });

  it("never duplicates WETH when the pair IS WETH in another casing", () => {
    expect(claimFeeTokensFor(BASE, WETH_ROBINHOOD.toUpperCase())).toEqual([WETH_ROBINHOOD]);
  });

  it("ignores a pair that is not allow-listed rather than reading a junk bucket", () => {
    // An un-allow-listed pair means the row is untrusted; reading its bucket would
    // be pointless and would spend a metered call on an attacker-chosen address.
    expect(claimFeeTokensFor(BASE, USDC_BASE)).toEqual([WETH_ROBINHOOD]);
    expect(claimFeeTokensFor(BASE, "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef")).toEqual([
      WETH_ROBINHOOD,
    ]);
    expect(claimFeeTokensFor(BASE, "not-an-address")).toEqual([WETH_ROBINHOOD]);
  });
});

describe("buildClaimableBalances — pairing raw reads back to their numeraire", () => {
  it("zips fee tokens to amounts in order", () => {
    const out = buildClaimableBalances(BASE, [WETH_ROBINHOOD, NVDA_ROBINHOOD], [BigInt(5), BigInt(7)]);
    expect(out).toEqual([
      { numeraire: weth, raw: BigInt(5) },
      { numeraire: mini, raw: BigInt(7) },
    ]);
  });

  it("drops zero balances so the UI never renders an empty bucket", () => {
    const out = buildClaimableBalances(BASE, [WETH_ROBINHOOD, NVDA_ROBINHOOD], [BigInt(0), BigInt(7)]);
    expect(out).toEqual([{ numeraire: mini, raw: BigInt(7) }]);
  });

  it("returns an empty list when everything is zero", () => {
    expect(buildClaimableBalances(BASE, [WETH_ROBINHOOD, NVDA_ROBINHOOD], [BigInt(0), BigInt(0)])).toEqual([]);
  });

  it("ignores a fee token that is not allow-listed", () => {
    expect(buildClaimableBalances(BASE, [USDC_BASE], [BigInt(9)])).toEqual([]);
  });
});

describe("formatClaimable — the string a creator reads before clicking claim", () => {
  it("renders nothing claimable as a dash", () => {
    expect(formatClaimable([])).toBe("—");
  });

  it("renders WETH at 6dp, matching the existing card", () => {
    // 0.05 WETH
    expect(formatClaimable([{ numeraire: weth, raw: BigInt("50000000000000000") }])).toBe(
      "0.050000 WETH",
    );
  });

  it("scales by the numeraire's own decimals, not a hardcoded 1e18", () => {
    // 1,200,000 NVDA at 18 decimals.
    const raw = BigInt("1200000") * BigInt("1000000000000000000");
    expect(formatClaimable([{ numeraire: mini, raw }])).toContain("1,200,000");
    expect(formatClaimable([{ numeraire: mini, raw }])).toContain("NVDA");
  });

  it("scales a 6-decimal numeraire correctly", () => {
    // Every numeraire on the allow-list today is 18 decimals, so an 18-decimal
    // fixture cannot distinguish `10 ** decimals` from a hardcoded `1e18` — the
    // mutation check proved that blind spot is real. A 6-decimal numeraire is the
    // only shape that observes the bug, and USDC (6dp) is the next one queued.
    const sixDecimal = { ...mini, symbol: "USDC", decimals: 6 };
    // 1,200,000 USDC == 1.2e12 raw at 6dp. Read as 18dp it would be 0.0000012.
    const raw = BigInt("1200000") * BigInt("1000000");
    expect(formatClaimable([{ numeraire: sixDecimal, raw }])).toBe("1,200,000 USDC");
  });

  it("joins multiple numeraires", () => {
    const out = formatClaimable([
      { numeraire: weth, raw: BigInt("50000000000000000") },
      { numeraire: mini, raw: BigInt("1200000") * BigInt("1000000000000000000") },
    ]);
    expect(out).toBe("0.050000 WETH + 1,200,000 NVDA");
  });

  it("does not render a thin-market token in misleading scientific notation", () => {
    const out = formatClaimable([{ numeraire: mini, raw: BigInt("1000000000000000000") }]);
    expect(out).not.toMatch(/e[+-]/i);
  });
});

describe("totalClaimableIsZero — gates the claim button", () => {
  it("is true for an empty list", () => {
    expect(totalClaimableIsZero([])).toBe(true);
  });

  it("is true when every balance is zero", () => {
    const balances: ClaimableBalance[] = [
      { numeraire: weth, raw: BigInt(0) },
      { numeraire: mini, raw: BigInt(0) },
    ];
    expect(totalClaimableIsZero(balances)).toBe(true);
  });

  it("is false when ANY numeraire has a balance", () => {
    // The regression that matters: a NVDA-only balance must enable the button.
    // Before this feature the button read WETH alone and stayed disabled, which
    // is how NVDA fees would have become unclaimable from the UI.
    expect(totalClaimableIsZero([{ numeraire: mini, raw: BigInt(1) }])).toBe(false);
    expect(totalClaimableIsZero([{ numeraire: weth, raw: BigInt(1) }])).toBe(false);
  });
});

/**
 * USDG fees are the first money this system counts at a width other than 18.
 *
 * A launch mispriced by wrong decimals is loud eventually — the coin opens at an
 * absurd market cap. Fee accounting is not: a USDG bucket read as 18 decimals
 * reports a real balance as 10^-12 of itself, which renders as "no fees" and
 * looks exactly like a quiet week. These pin the conversion at the seam that
 * turns a raw on-chain amount into a number a person acts on.
 */
describe("claimable balances — USDG at SIX decimals", () => {
  const usdg = getNumeraire(BASE, USDG_ROBINHOOD)!;

  it("reads the USDG bucket for a USDG-paired coin", () => {
    expect(claimFeeTokensFor(BASE, USDG_ROBINHOOD)).toEqual([
      WETH_ROBINHOOD.toLowerCase(),
      USDG_ROBINHOOD.toLowerCase(),
    ]);
  });

  it("renders one whole USDG as 1.000000, not 0.000000", () => {
    const balances = buildClaimableBalances(BASE, [USDG_ROBINHOOD], [BigInt(1_000_000)]);
    expect(balances).toHaveLength(1);
    expect(balances[0].numeraire.symbol).toBe("USDG");
    expect(formatClaimable(balances)).toBe("1.000000 USDG");
  });

  it("renders a realistic 1,234.56 USDG fee bucket as 1,235", () => {
    const balances = buildClaimableBalances(BASE, [USDG_ROBINHOOD], [BigInt(1_234_560_000)]);
    expect(formatClaimable(balances)).toBe("1,235 USDG");
  });

  /**
   * The exact bug this guards. Read at 18 decimals, one whole USDG becomes
   * 1e-12 and the card prints "0.000000 USDG" — indistinguishable from a quiet
   * week, on real money that is actually sitting there.
   */
  it("does NOT read the USDG amount at eighteen decimals", () => {
    expect(usdg.decimals).toBe(6);
    const balances = buildClaimableBalances(BASE, [USDG_ROBINHOOD], [BigInt(1_000_000)]);
    expect(formatClaimable(balances)).not.toBe("0.000000 USDG");
  });

  it("still drops an empty USDG bucket rather than rendering a zero row", () => {
    expect(buildClaimableBalances(BASE, [USDG_ROBINHOOD], [BigInt(0)])).toEqual([]);
  });
});
