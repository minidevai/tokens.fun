import { describe, it, expect } from "vitest";
import {
  getChain,
  isSupportedChain,
  DEFAULT_CHAIN_ID,
  SUPPORTED_CHAIN_IDS,
  SUPPORTED_VIEM_CHAINS,
} from "../registry";
import { resolveChain, chainKeyToId } from "../activeChain";

describe("chain registry", () => {
  it("defaults to Base", () => expect(DEFAULT_CHAIN_ID).toBe(8453));

  it("supports Base, Robinhood, and Arbitrum", () =>
    expect([...SUPPORTED_CHAIN_IDS].sort((a, b) => a - b)).toEqual([
      4663, 8453, 42161,
    ]));

  it("resolves Arbitrum addresses (verified on-chain 2026-08-03)", () => {
    const arb = getChain(42161);
    expect(arb.key).toBe("arbitrum");
    expect(arb.weth.toLowerCase()).toBe(
      "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
    );
    // Arbitrum's factory has the DYNAMIC hook enabled (deploy simulates OK),
    // unlike Robinhood — so dynamic is the default here, matching Base.
    expect(arb.poolHook.toLowerCase()).toBe(
      "0xfd213be7883db36e1049dc42f5bd6a0ec66b68cc",
    );
    expect(arb.feeType).toBe("dynamic");
    expect(arb.geckoTerminalSlug).toBe("arbitrum");
    expect(arb.moralisChain).toBe("arbitrum");
    expect(arb.clankerLocker.toLowerCase()).toBe(
      "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    );
    expect(arb.uniPoolManager.toLowerCase()).toBe(
      "0x360e68faccca8ca495c1b759fd9eee466db9fb32",
    );
    expect(arb.explorerTokenUrl("0xabc")).toBe(
      "https://arbiscan.io/token/0xabc",
    );
  });

  it("resolves Robinhood addresses", () => {
    const rh = getChain(4663);
    expect(rh.key).toBe("robinhood");
    expect(rh.weth.toLowerCase()).toBe(
      "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    );
    // Robinhood's enabled hook is the STATIC hook (the dynamic one reverts on-chain).
    expect(rh.poolHook.toLowerCase()).toBe(
      "0x48b8f6ad3a1b4aa477314c9a23035b8f84dde8cc",
    );
    expect(rh.feeType).toBe("static");
    expect(rh.geckoTerminalSlug).toBe("robinhood");
    expect(rh.explorerTokenUrl("0xabc")).toBe(
      "https://robinhoodchain.blockscout.com/token/0xabc",
    );
  });

  it("carries per-chain branding", () => {
    expect(getChain(8453).logo).toBe("/images/base.png");
    expect(getChain(4663).logo).toBe("/images/robinhood.png");
    expect(getChain(4663).label).toBe("Robinhood Chain");
    expect(getChain(42161).logo).toBe("/images/arbitrum.png");
    expect(getChain(42161).label).toBe("Arbitrum");
  });

  it("Base hook differs from Robinhood hook, and fee types differ", () => {
    expect(getChain(8453).poolHook).not.toBe(getChain(4663).poolHook);
    expect(getChain(8453).feeType).toBe("dynamic");
    expect(getChain(4663).feeType).toBe("static");
  });

  it("shares the canonical Permit2 across chains", () =>
    expect(getChain(8453).permit2).toBe(getChain(4663).permit2));

  it("exposes viem chains for the wallet provider (incl. Arbitrum)", () => {
    const ids = SUPPORTED_VIEM_CHAINS.map((c) => c.id).sort((a, b) => a - b);
    expect(ids).toEqual([4663, 8453, 42161]);
    // Order mirrors SUPPORTED_CHAIN_IDS so Base stays first (the default).
    expect(SUPPORTED_VIEM_CHAINS[0].id).toBe(8453);
  });

  it("declares anti-sniper support per chain", () => {
    // Base (dynamic hook V2) and Robinhood (static MEV module) both encode the
    // descending sniper fee into mevModuleData. Arbitrum has NO mevModuleV2, so
    // the SDK emits empty mevModuleData — the anti-sniper fee is never applied
    // (verified on-chain + at the SDK level 2026-08-05).
    expect(getChain(8453).supportsAntiSniper).toBe(true);
    expect(getChain(4663).supportsAntiSniper).toBe(true);
    expect(getChain(42161).supportsAntiSniper).toBe(false);
  });

  it("throws on unsupported chain", () => expect(() => getChain(1)).toThrow());

  it("isSupportedChain guards", () => {
    expect(isSupportedChain(4663)).toBe(true);
    expect(isSupportedChain(8453)).toBe(true);
    expect(isSupportedChain(42161)).toBe(true);
    expect(isSupportedChain(1)).toBe(false);
  });
});

describe("activeChain helpers", () => {
  it("resolveChain clamps untrusted input to Base", () => {
    expect(resolveChain("4663").chainId).toBe(4663);
    expect(resolveChain(4663).chainId).toBe(4663);
    expect(resolveChain("999").chainId).toBe(8453);
    expect(resolveChain(undefined).chainId).toBe(8453);
    expect(resolveChain("notanumber").chainId).toBe(8453);
  });

  it("chainKeyToId maps toggle keys", () => {
    expect(chainKeyToId("robinhood")).toBe(4663);
    expect(chainKeyToId("base")).toBe(8453);
    expect(chainKeyToId("arbitrum")).toBe(42161);
    expect(chainKeyToId(null)).toBe(8453);
    expect(chainKeyToId("garbage")).toBe(8453);
  });
});
