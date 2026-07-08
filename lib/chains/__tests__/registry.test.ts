import { describe, it, expect } from "vitest";
import {
  CHAINS,
  SUPPORTED_CHAIN_IDS,
  getChainConfig,
  isSupportedChainId,
  getChainConfigBySlug,
  toChainIdHex,
} from "../registry";

describe("chain registry", () => {
  it("supports exactly Base (8453) and Arbitrum (42161)", () => {
    expect([...SUPPORTED_CHAIN_IDS].sort((a, b) => a - b)).toEqual([8453, 42161]);
  });

  it("maps Base to the Doppler protocol with correct network metadata", () => {
    const base = getChainConfig(8453);
    expect(base.chainId).toBe(8453);
    expect(base.slug).toBe("base");
    expect(base.displayName).toBe("Base");
    expect(base.protocol).toBe("doppler");
    expect(base.chainIdHex).toBe("0x2105");
    expect(base.blockExplorer.url).toBe("https://basescan.org");
    expect(base.nativeCurrency.symbol).toBe("ETH");
    // canonical Base WETH — must match the DB pairedToken default
    expect(base.wrappedNative.toLowerCase()).toBe(
      "0x4200000000000000000000000000000000000006",
    );
  });

  it("maps Arbitrum to the Clanker protocol with correct network metadata", () => {
    const arb = getChainConfig(42161);
    expect(arb.chainId).toBe(42161);
    expect(arb.slug).toBe("arbitrum");
    expect(arb.displayName).toBe("Arbitrum");
    expect(arb.protocol).toBe("clanker");
    expect(arb.chainIdHex).toBe("0xa4b1");
    expect(arb.blockExplorer.url).toBe("https://arbiscan.io");
    expect(arb.nativeCurrency.symbol).toBe("ETH");
    // canonical Arbitrum One WETH (matches clanker-sdk WETH_ADDRESSES[arbitrum.id])
    expect(arb.wrappedNative.toLowerCase()).toBe(
      "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
    );
  });

  it("isSupportedChainId is true only for registered chains", () => {
    expect(isSupportedChainId(8453)).toBe(true);
    expect(isSupportedChainId(42161)).toBe(true);
    expect(isSupportedChainId(1)).toBe(false); // Ethereum mainnet not supported
    expect(isSupportedChainId(10143)).toBe(false); // Monad not supported
    expect(isSupportedChainId(undefined as unknown as number)).toBe(false);
  });

  it("getChainConfig throws on an unsupported chain id", () => {
    expect(() => getChainConfig(1)).toThrow(/unsupported chain/i);
  });

  it("resolves config by slug, case-insensitively", () => {
    expect(getChainConfigBySlug("arbitrum").chainId).toBe(42161);
    expect(getChainConfigBySlug("BASE").chainId).toBe(8453);
    expect(() => getChainConfigBySlug("polygon")).toThrow(/unsupported chain/i);
  });

  it("toChainIdHex converts decimal chain ids to EIP-155 hex", () => {
    expect(toChainIdHex(8453)).toBe("0x2105");
    expect(toChainIdHex(42161)).toBe("0xa4b1");
  });

  it("CHAINS is keyed by numeric chain id and self-consistent", () => {
    for (const id of SUPPORTED_CHAIN_IDS) {
      expect(CHAINS[id].chainId).toBe(id);
      expect(toChainIdHex(id)).toBe(CHAINS[id].chainIdHex);
    }
  });
});
