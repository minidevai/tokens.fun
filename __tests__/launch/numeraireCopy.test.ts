import { describe, it, expect } from "vitest";
import {
  NVDA_ROBINHOOD,
  WETH_ROBINHOOD,
  WETH_ARBITRUM,
  defaultNumeraire,
  getNumeraire,
  type Numeraire,
} from "@/lib/launch/numeraires";
import {
  deployNumeraireParam,
  numeraireCopy,
  formatNumeraireFeeAmount,
  numeraireOptions,
  resolveNumeraire,
} from "@/lib/launch/numeraireCopy";

const BASE = 4663; // Robinhood — the only chain with non-WETH numeraires
const ARBITRUM = 42161;

const WETH = defaultNumeraire(BASE);
const NVDA = getNumeraire(BASE, NVDA_ROBINHOOD) as Numeraire;

/**
 * The copy rendered by CreateSection/ClankerTokenModal *before* the numeraire
 * picker existed, byte for byte. A WETH launch is the overwhelming majority of
 * launches and its wording is not being changed by this feature — if any of
 * these strings drift, the regression is real and this test must fail.
 */
const TODAY_WETH = {
  rewardWalletHint: "Wallet that receives your share of trading fees (paid in WETH).",
  feeSplitHeading:
    "Trading fees (WETH) split — Clanker keeps a fixed 20% off the top; these shares are of the rest:",
  creatorShareNote:
    "You will receive 40% of this token's LP trading fees (paid in WETH), per the split above.",
  poolSummary: "WETH paired, ~10 ETH starting mcap",
} as const;

describe("numeraireCopy", () => {
  it("reproduces today's WETH copy byte-for-byte", () => {
    const copy = numeraireCopy(WETH);
    expect(copy.rewardWalletHint).toBe(TODAY_WETH.rewardWalletHint);
    expect(copy.feeSplitHeading).toBe(TODAY_WETH.feeSplitHeading);
    expect(copy.creatorShareNote).toBe(TODAY_WETH.creatorShareNote);
    expect(copy.poolSummary).toBe(TODAY_WETH.poolSummary);
  });

  // The bug this feature fixes: fees accrue in the PAIRED token, so every
  // "(paid in WETH)" is a lie on a NVDA-paired launch.
  it("names the selected numeraire, not WETH, in every fee string", () => {
    const copy = numeraireCopy(NVDA);
    expect(copy.symbol).toBe("NVDA");
    expect(copy.rewardWalletHint).toBe(
      "Wallet that receives your share of trading fees (paid in NVDA).",
    );
    expect(copy.feeSplitHeading).toBe(
      "Trading fees (NVDA) split — Clanker keeps a fixed 20% off the top; these shares are of the rest:",
    );
    expect(copy.creatorShareNote).toBe(
      "You will receive 40% of this token's LP trading fees (paid in NVDA), per the split above.",
    );
    expect(copy.poolSummary).toBe("NVDA paired, ~10 ETH starting mcap");
    for (const s of Object.values(copy)) {
      if (typeof s === "string") expect(s).not.toContain("WETH");
    }
  });

});

describe("numeraireOptions", () => {
  it("lists every allow-listed numeraire for the chain, default first", () => {
    const opts = numeraireOptions(BASE);
    expect(opts.map((o) => o.symbol)).toEqual(["WETH", "NVDA", "TSLA", "COIN", "USDG"]);
    expect(opts.slice(0, 2).map((o) => o.address)).toEqual([WETH_ROBINHOOD, NVDA_ROBINHOOD]);
  });

  it("selects the chain default when nothing is chosen", () => {
    const opts = numeraireOptions(BASE);
    expect(opts.filter((o) => o.selected).map((o) => o.symbol)).toEqual(["WETH"]);
    expect(opts[0].isDefault).toBe(true);
    expect(opts[1].isDefault).toBe(false);
  });

  it("selects exactly the chosen numeraire, accepting any casing", () => {
    const opts = numeraireOptions(BASE, NVDA_ROBINHOOD.toUpperCase().replace("0X", "0x"));
    expect(opts.filter((o) => o.selected).map((o) => o.symbol)).toEqual(["NVDA"]);
  });

  // Client-side only — the server re-validates. This just keeps the form from
  // presenting a selection the server would reject.
  it.each(["", "0xdeadbeef", "not-an-address", null, undefined, 42])(
    "falls back to the default selection for non-allow-listed input %j",
    (bad) => {
      const opts = numeraireOptions(BASE, bad as unknown);
      expect(opts.filter((o) => o.selected).map((o) => o.symbol)).toEqual(["WETH"]);
    },
  );

  it("badges only the default, and describes each neutrally", () => {
    // NVDA is offered as a first-class pairing, not a flagged one: no risk badge
    // and no market-quality language. What each option means for the launcher is
    // just which token their fees arrive in.
    const [weth, mini] = numeraireOptions(BASE);
    expect(weth.badge).toBe("Default");
    expect(mini.badge).toBeNull();
    expect(weth.description).toBe("Fees paid in WETH.");
    expect(mini.description).toBe("Fees paid in NVDA.");
  });

  it("returns a single selected option on a chain with only WETH", () => {
    const opts = numeraireOptions(ARBITRUM);
    expect(opts).toHaveLength(1);
    expect(opts[0].address).toBe(WETH_ARBITRUM);
    expect(opts[0].selected).toBe(true);
  });

  it("returns an empty list for an unconfigured chain instead of throwing", () => {
    expect(numeraireOptions(999999)).toEqual([]);
  });
});

describe("resolveNumeraire", () => {
  it("returns the allow-listed entry when the choice is admissible", () => {
    expect(resolveNumeraire(BASE, NVDA_ROBINHOOD)?.symbol).toBe("NVDA");
  });

  it("falls back to the chain default for anything not allow-listed", () => {
    expect(resolveNumeraire(BASE, "0xdeadbeef")?.symbol).toBe("WETH");
    expect(resolveNumeraire(BASE)?.symbol).toBe("WETH");
  });

  it("returns null rather than throwing on an unconfigured chain", () => {
    expect(resolveNumeraire(999999, WETH_ROBINHOOD)).toBeNull();
  });
});

describe("deployNumeraireParam", () => {
  // Omitting the field on the default keeps the deploy body byte-identical to
  // what every existing launch sends today.
  it("omits the field when the selection is the chain default", () => {
    expect(deployNumeraireParam(BASE, WETH_ROBINHOOD)).toBeUndefined();
    expect(deployNumeraireParam(BASE)).toBeUndefined();
    expect(deployNumeraireParam(BASE, "garbage")).toBeUndefined();
  });

  it("sends the lower-cased allow-listed address for a non-default choice", () => {
    expect(deployNumeraireParam(BASE, NVDA_ROBINHOOD.toUpperCase().replace("0X", "0x"))).toBe(
      NVDA_ROBINHOOD,
    );
  });

  it("omits the field on an unconfigured chain", () => {
    expect(deployNumeraireParam(999999, NVDA_ROBINHOOD)).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/*                       formatNumeraireFeeAmount                              */
/* -------------------------------------------------------------------------- */

/**
 * The admin revenue card rendered `Number(BigInt(wethFeesRaw)) / 1e18` under a
 * hardcoded "WETH" label. That field is NOT a WETH balance — it is denominated
 * in whatever numeraire the pool actually pairs against
 * (`revenue-snapshot.ts:232`), and the snapshot has always shipped the right
 * decimals next to it in `prices.numeraire.decimals`.
 *
 * Every numeraire was 18 decimals, so the shortcut was invisible. With USDG at
 * 6 it renders a real balance as 10^-12 of itself: 1,234.56 USDG shows as
 * 0.000000, which reads as "no fees" on a money screen.
 *
 * Lives here rather than in the component because this repo's vitest is
 * node-only and does not collect .tsx — so anything in a component is untested
 * by construction, and this is money.
 */
describe("formatNumeraireFeeAmount", () => {
  it("renders one whole USDG as 1, not 0.000000", () => {
    expect(formatNumeraireFeeAmount("1000000", 6)).toBe("1.000000");
  });

  it("renders a realistic 1,234.56 USDG fee correctly", () => {
    expect(formatNumeraireFeeAmount("1234560000", 6)).toBe("1234.560000");
  });

  it("is unchanged for an 18-decimal numeraire", () => {
    expect(formatNumeraireFeeAmount("50000000000000000", 18)).toBe("0.050000");
  });

  /** The exact regression: reading a 6-decimal amount as 18 rounds to zero. */
  it("does not read a 6-decimal amount as eighteen", () => {
    expect(formatNumeraireFeeAmount("1000000", 6)).not.toBe(
      formatNumeraireFeeAmount("1000000", 18),
    );
    expect(formatNumeraireFeeAmount("1000000", 18)).toBe("0.000000");
  });

  /**
   * `decimals` is null in the snapshot whenever the numeraire is not
   * allow-listed — which means its width is unknown. Falling back to 18 there
   * would be a guess on a money figure, so say so instead.
   */
  it("refuses to guess when decimals are unknown", () => {
    expect(formatNumeraireFeeAmount("1000000", null)).toBe("—");
  });

  it("handles a zero and a missing amount", () => {
    expect(formatNumeraireFeeAmount("0", 6)).toBe("0.000000");
    expect(formatNumeraireFeeAmount(null, 6)).toBe("0.000000");
  });

  it("respects a caller-chosen precision", () => {
    expect(formatNumeraireFeeAmount("1234560000", 6, 2)).toBe("1234.56");
  });
});
