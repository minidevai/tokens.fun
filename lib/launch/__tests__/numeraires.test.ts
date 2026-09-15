import { describe, it, expect } from "vitest";
import {
  isAllowedNumeraire,
  getNumeraire,
  assertAllowedNumeraire,
  listNumeraires,
  listLiveNumeraires,
  defaultNumeraire,
  NVDAC_BASE,
  WETH_BASE,
  WETH_ROBINHOOD,
  NVDA_ROBINHOOD,
  TSLA_ROBINHOOD,
  COIN_ROBINHOOD,
  USDG_ROBINHOOD,
  USDG_ETH_POOL_ID,
} from "../numeraires";

const BASE = 8453;
const ROBINHOOD = 4663;
const ARBITRUM = 42161;

/** Real, well-known ERC20s that are deliberately NOT admissible. */
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const MINI_BASE = "0x534b7aad1cdb6f02ec48cabe428f0d9131e40b07";
const ATTACKER = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

describe("numeraire allow-list", () => {
  /**
   * The product decision: the create-form picker offers non-WETH numeraires on
   * Robinhood Chain AND (as of the NVDAc go-live) NVDAc on Base. Arbitrum stays
   * strictly WETH-only.
   */
  describe("the create-form picker offers non-WETH on Robinhood and NVDAc on Base", () => {
    it("the LIVE (picker) list on Base is WETH + NVDAc", () => {
      expect(listLiveNumeraires(BASE).map((n) => n.symbol).sort()).toEqual(["NVDAc", "WETH"]);
    });

    it("NVDAc is live on Base; MINI is admissible but experimental", () => {
      expect(listNumeraires(BASE).map((n) => n.symbol).sort()).toEqual(["MINI", "NVDAc", "WETH"]);
      expect(getNumeraire(BASE, NVDAC_BASE)!.status).toBe("live");
      expect(getNumeraire(BASE, MINI_BASE)!.status).toBe("experimental");
    });

    it("offers exactly WETH on Arbitrum", () => {
      expect(listNumeraires(ARBITRUM).map((n) => n.symbol)).toEqual(["WETH"]);
    });

    it("offers WETH, the three equities and USDG on Robinhood", () => {
      expect(listNumeraires(ROBINHOOD).map((n) => n.symbol).sort()).toEqual([
        "COIN",
        "NVDA",
        "TSLA",
        "USDG",
        "WETH",
      ]);
    });

    it("Arbitrum stays strictly WETH-only (no non-WETH live numeraire)", () => {
      // Guards against someone flipping the Arbitrum entry to a non-WETH numeraire
      // without a reviewed pool. Base intentionally now carries live NVDAc.
      for (const n of listLiveNumeraires(ARBITRUM)) {
        expect(n.symbol).toBe("WETH");
      }
      expect(listNumeraires(ARBITRUM).map((n) => n.symbol)).toEqual(["WETH"]);
    });

    it("admits MINI on Base (experimental) but nowhere else", () => {
      // MINI is registered on Base as an experimental numeraire (server-admitted,
      // hidden from the live picker). It remains inadmissible on Robinhood/Arbitrum.
      expect(isAllowedNumeraire(BASE, MINI_BASE)).toBe(true);
      for (const chainId of [ROBINHOOD, ARBITRUM]) {
        expect(isAllowedNumeraire(chainId, MINI_BASE)).toBe(false);
      }
    });
  });

  describe("admission", () => {
    it("admits WETH on every supported chain", () => {
      expect(isAllowedNumeraire(BASE, WETH_BASE)).toBe(true);
      expect(isAllowedNumeraire(ROBINHOOD, WETH_ROBINHOOD)).toBe(true);
    });

    it.each([
      ["NVDA", NVDA_ROBINHOOD],
      ["TSLA", TSLA_ROBINHOOD],
      ["COIN", COIN_ROBINHOOD],
    ])("admits %s on Robinhood", (_sym, addr) => {
      expect(isAllowedNumeraire(ROBINHOOD, addr)).toBe(true);
    });

    it("rejects an ERC20 that is real but not allow-listed", () => {
      // Admission is opt-in, not a hostility check.
      expect(isAllowedNumeraire(BASE, USDC_BASE)).toBe(false);
    });

    it("rejects an arbitrary attacker-supplied address", () => {
      expect(isAllowedNumeraire(ROBINHOOD, ATTACKER)).toBe(false);
    });
  });

  describe("input normalisation — a checksummed address is the same token", () => {
    it("admits the checksummed form of NVDA", () => {
      expect(isAllowedNumeraire(ROBINHOOD, "0xD0601CE157DB5BDC3162BBAC2A2C8AF5320D9EEC")).toBe(true);
    });

    it("admits the upper-cased form of WETH", () => {
      expect(isAllowedNumeraire(BASE, WETH_BASE.toUpperCase())).toBe(true);
    });
  });

  describe("malformed input is rejected, never thrown on", () => {
    // save-deployment feeds this straight from a POST body, so it must survive junk.
    const junk: unknown[] = [
      "",
      "0x",
      "not-an-address",
      "0xd0601ce157db5bdc3162bbac2a2c8af5320d9ee", // 39 nibbles
      "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eecc", // 41 nibbles
      "d0601ce157db5bdc3162bbac2a2c8af5320d9eec", // no 0x
      null,
      undefined,
      42,
      {},
      [],
    ];

    it.each(junk.map((v) => [JSON.stringify(v) ?? String(v), v]))("rejects %s", (_label, value) => {
      expect(isAllowedNumeraire(ROBINHOOD, value as string)).toBe(false);
    });
  });

  describe("chain scoping — an allow-list entry is per chain", () => {
    it("does not admit Robinhood NVDA on Base", () => {
      expect(isAllowedNumeraire(BASE, NVDA_ROBINHOOD)).toBe(false);
    });

    it("does not admit Base WETH on Robinhood (different WETH address)", () => {
      expect(isAllowedNumeraire(ROBINHOOD, WETH_BASE)).toBe(false);
    });

    it("rejects everything on an unsupported chain", () => {
      expect(isAllowedNumeraire(999999, WETH_BASE)).toBe(false);
      expect(isAllowedNumeraire(999999, NVDA_ROBINHOOD)).toBe(false);
    });
  });

  describe("metadata — downstream maths depends on these being right", () => {
    it.each([
      ["NVDA", NVDA_ROBINHOOD],
      ["TSLA", TSLA_ROBINHOOD],
      ["COIN", COIN_ROBINHOOD],
    ])("reports %s as 18 decimals", (_sym, addr) => {
      // Verified on-chain 2026-08-12: decimals() == 18 for all three.
      expect(getNumeraire(ROBINHOOD, addr)?.decimals).toBe(18);
    });

    it("gives every entry a symbol and a price source", () => {
      for (const chainId of [BASE, ARBITRUM, ROBINHOOD]) {
        for (const n of listNumeraires(chainId)) {
          expect(n.symbol).toBeTruthy();
          expect(n.priceSource).toBeTruthy();
          expect(n.decimals).toBeGreaterThan(0);
          expect(n.chainId).toBe(chainId);
        }
      }
    });

    it("stores every address lower-cased so DB comparisons are stable", () => {
      for (const chainId of [BASE, ARBITRUM, ROBINHOOD]) {
        for (const n of listNumeraires(chainId)) {
          expect(n.address).toBe(n.address.toLowerCase());
        }
      }
    });

    it("returns null for a token that is not admitted", () => {
      expect(getNumeraire(BASE, USDC_BASE)).toBeNull();
    });
  });

  describe("defaultNumeraire — the existing behaviour must not change", () => {
    it("defaults every supported chain to that chain's WETH", () => {
      for (const chainId of [BASE, ARBITRUM, ROBINHOOD]) {
        expect(defaultNumeraire(chainId).symbol).toBe("WETH");
        expect(defaultNumeraire(chainId).chainId).toBe(chainId);
      }
      expect(defaultNumeraire(BASE).address).toBe(WETH_BASE);
      expect(defaultNumeraire(ROBINHOOD).address).toBe(WETH_ROBINHOOD);
    });

    it("puts WETH first on Robinhood so the picker defaults to it", () => {
      expect(listNumeraires(ROBINHOOD)[0].symbol).toBe("WETH");
    });
  });

  describe("assertAllowedNumeraire — the server-side gate", () => {
    it("returns the entry when admitted", () => {
      expect(assertAllowedNumeraire(ROBINHOOD, NVDA_ROBINHOOD).symbol).toBe("NVDA");
    });

    it("throws on a non-admitted token", () => {
      expect(() => assertAllowedNumeraire(BASE, USDC_BASE)).toThrow();
    });

    it("throws when a Robinhood numeraire is used on Base", () => {
      expect(() => assertAllowedNumeraire(BASE, NVDA_ROBINHOOD)).toThrow(/not allow-listed/i);
    });

    it("names the offending token in the error so a 400 is actionable", () => {
      expect(() => assertAllowedNumeraire(ROBINHOOD, ATTACKER)).toThrow(/deadbeef/i);
    });

    it("throws on malformed input rather than admitting it", () => {
      expect(() => assertAllowedNumeraire(ROBINHOOD, "" as string)).toThrow();
    });
  });

  describe("listNumeraires", () => {
    it("returns an empty list for an unsupported chain", () => {
      expect(listNumeraires(999999)).toEqual([]);
    });

    it("never lets a caller mutate the registry", () => {
      const first = listNumeraires(ROBINHOOD);
      first.pop();
      expect(listNumeraires(ROBINHOOD)).toHaveLength(5);
    });
  });

  /**
   * USDG — Paxos's Global Dollar on Robinhood Chain.
   *
   * The first SIX-decimal numeraire and the first stablecoin. Everything that
   * has ever been paired against was 18 decimals, so the decimals value here is
   * not a detail: declaring USDG as 18 yields launch tick -155000 instead of
   * -431200, which is a ~10^12x mispricing that passes every bounds check in
   * the system and shows up only as a coin that opens at the wrong market cap.
   * That is the same failure documented at the top of numeraireTick.ts.
   *
   * Verified on-chain at chain 4663: name() "Global Dollar", symbol() "USDG",
   * decimals() 6, totalSupply() 366,379,351.381056. Cross-checked against
   * CoinGecko detail_platforms (robinhood -> this address, dp 6).
   */
  describe("USDG on Robinhood", () => {
    it("is admitted on Robinhood", () => {
      expect(isAllowedNumeraire(ROBINHOOD, USDG_ROBINHOOD)).toBe(true);
    });

    it("carries SIX decimals, not eighteen", () => {
      expect(getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.decimals).toBe(6);
    });

    it("resolves regardless of casing and surrounding whitespace", () => {
      const upper = USDG_ROBINHOOD.toUpperCase().replace("0X", "0x");
      expect(getNumeraire(ROBINHOOD, upper)?.symbol).toBe("USDG");
      expect(getNumeraire(ROBINHOOD, `  ${USDG_ROBINHOOD}  `)?.symbol).toBe("USDG");
    });

    it("is stored lower-cased so it compares against DB columns and event args", () => {
      expect(getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.address).toBe(USDG_ROBINHOOD.toLowerCase());
    });

    /**
     * USDG is deployed on Ethereum, Ink, Solana and X Layer too, at DIFFERENT
     * addresses. Admitting this address anywhere but 4663 would name a token
     * that does not exist there.
     */
    it("is NOT admitted on Base or Arbitrum", () => {
      expect(isAllowedNumeraire(BASE, USDG_ROBINHOOD)).toBe(false);
      expect(isAllowedNumeraire(ARBITRUM, USDG_ROBINHOOD)).toBe(false);
    });

    it("throws server-side when used off Robinhood", () => {
      expect(() => assertAllowedNumeraire(BASE, USDG_ROBINHOOD)).toThrow(/not allow-listed/i);
      expect(() => assertAllowedNumeraire(ARBITRUM, USDG_ROBINHOOD)).toThrow(/not allow-listed/i);
    });

    it("does not become the default — WETH still is", () => {
      expect(defaultNumeraire(ROBINHOOD).symbol).toBe("WETH");
      expect(defaultNumeraire(ROBINHOOD).address).toBe(WETH_ROBINHOOD.toLowerCase());
    });

    /**
     * The fiat-peg trap. USDG is a $1 stablecoin, so `fiat-peg` looks like the
     * obvious PriceSource. It is wrong: routePlan.ts returns no bridge for any
     * source that is not v4-twap, so a fiat-peg USDG coin would price correctly
     * and be UNBUYABLE with ETH. v4-twap gives price and bridge from one pool.
     */
    it("prices through the v4 TWAP, NOT as a fiat peg", () => {
      const source = getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.priceSource;
      expect(source?.kind).toBe("v4-twap");
    });

    it("quotes against NATIVE ETH, matching the pool that actually exists", () => {
      const source = getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.priceSource;
      expect(source).toMatchObject({ quote: "native-eth", poolId: USDG_ETH_POOL_ID });
    });

    /**
     * The equities share one frozen bridge shape (fee 50000 / spacing 1000).
     * USDG's real pool is fee 460 / spacing 9 — recovered from the PoolManager
     * Initialize event and confirmed by re-deriving the pool id. Reusing the
     * equity shape would name a pool that does not exist.
     */
    it("has its own bridge parameters, not the equities' shared shape", () => {
      const source = getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.priceSource;
      expect(source).toMatchObject({ bridge: { fee: 460, tickSpacing: 9 } });

      const nvda = getNumeraire(ROBINHOOD, NVDA_ROBINHOOD)?.priceSource;
      expect(nvda).toMatchObject({ bridge: { fee: 50000, tickSpacing: 1000 } });
    });

    /** The peg is metadata for the sanity bound, not the price source. */
    it("declares its dollar peg so the TWAP can be sanity-bounded", () => {
      expect(getNumeraire(ROBINHOOD, USDG_ROBINHOOD)?.peg).toEqual({
        usd: 1,
        toleranceBps: 1000,
      });
    });

    it("leaves the equities without a peg — they are not pegged to anything", () => {
      expect(getNumeraire(ROBINHOOD, NVDA_ROBINHOOD)?.peg).toBeUndefined();
      expect(getNumeraire(ROBINHOOD, TSLA_ROBINHOOD)?.peg).toBeUndefined();
      expect(getNumeraire(ROBINHOOD, COIN_ROBINHOOD)?.peg).toBeUndefined();
    });
  });

});
