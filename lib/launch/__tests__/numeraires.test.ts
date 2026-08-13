import { describe, it, expect } from "vitest";
import {
  isAllowedNumeraire,
  getNumeraire,
  assertAllowedNumeraire,
  listNumeraires,
  defaultNumeraire,
  WETH_BASE,
  WETH_ROBINHOOD,
  NVDA_ROBINHOOD,
  TSLA_ROBINHOOD,
  COIN_ROBINHOOD,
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
   * The product decision: a launch may pair against something other than WETH
   * ONLY on Robinhood Chain. Every other chain is WETH-only, so this is the
   * invariant the whole feature rests on.
   */
  describe("non-WETH numeraires are Robinhood-only", () => {
    it("offers exactly WETH on Base", () => {
      expect(listNumeraires(BASE).map((n) => n.symbol)).toEqual(["WETH"]);
    });

    it("offers exactly WETH on Arbitrum", () => {
      expect(listNumeraires(ARBITRUM).map((n) => n.symbol)).toEqual(["WETH"]);
    });

    it("offers WETH plus the three equities on Robinhood", () => {
      expect(listNumeraires(ROBINHOOD).map((n) => n.symbol).sort()).toEqual([
        "COIN",
        "NVDA",
        "TSLA",
        "WETH",
      ]);
    });

    it("admits no non-WETH numeraire on any chain except Robinhood", () => {
      // Guards against someone re-adding one to Base later without noticing.
      for (const chainId of [BASE, ARBITRUM]) {
        for (const n of listNumeraires(chainId)) {
          expect(n.symbol).toBe("WETH");
        }
      }
    });

    it("rejects MINI on Base — it is no longer admissible anywhere", () => {
      for (const chainId of [BASE, ROBINHOOD, ARBITRUM]) {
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
      expect(listNumeraires(ROBINHOOD)).toHaveLength(4);
    });
  });
});
