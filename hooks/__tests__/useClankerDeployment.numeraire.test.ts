/**
 * The client deploy hook's numeraire resolution.
 *
 * This is a UX-level check only — /api/save-deployment re-verifies the numeraire
 * server-side and is the actual gate. What matters here is the CONTRACT the
 * create UI codes against: an optional `numeraire` on the deploy input that
 * defaults to the chain's WETH when omitted, so every existing caller is
 * unaffected.
 */
import { describe, it, expect, vi } from "vitest";

// The hook module pulls in Privy's browser SDK at import time; stub it out.
vi.mock("@privy-io/react-auth", () => ({
  usePrivy: () => ({ authenticated: false, getAccessToken: async () => null }),
  useWallets: () => ({ wallets: [] }),
}));

import { resolveLaunchNumeraire } from "../useClankerDeployment";
import { NVDA_ROBINHOOD, WETH_BASE, WETH_ROBINHOOD } from "@/lib/launch/numeraires";

const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("resolveLaunchNumeraire", () => {
  it("defaults to the chain's WETH when the numeraire is omitted", () => {
    expect(resolveLaunchNumeraire(4663, undefined).address).toBe(WETH_ROBINHOOD);
    expect(resolveLaunchNumeraire(4663, undefined).address).toBe(WETH_ROBINHOOD);
  });

  it("treats an empty string as 'not chosen' (the picker's initial state)", () => {
    expect(resolveLaunchNumeraire(4663, "").address).toBe(WETH_ROBINHOOD);
  });

  it("resolves NVDA on Robinhood, normalising casing", () => {
    expect(resolveLaunchNumeraire(4663, NVDA_ROBINHOOD).address).toBe(NVDA_ROBINHOOD);
    expect(
      resolveLaunchNumeraire(4663, "0xD0601CE157DB5BDC3162BBAC2A2C8AF5320D9EEC").address,
    ).toBe(NVDA_ROBINHOOD);
  });

  it("throws on a real-but-not-allow-listed ERC20 (USDC) rather than deploying against it", () => {
    expect(() => resolveLaunchNumeraire(4663, USDC_BASE)).toThrow(/not allow-listed/i);
  });

  it("throws on malformed input", () => {
    for (const bad of ["not-an-address", "0x123", "javascript:alert(1)"]) {
      expect(() => resolveLaunchNumeraire(4663, bad)).toThrow(/not allow-listed/i);
    }
  });

  it("scopes per chain — a Robinhood numeraire is not usable on Base or Arbitrum", () => {
    for (const chainId of [8453, 42161]) {
      expect(() => resolveLaunchNumeraire(chainId, NVDA_ROBINHOOD)).toThrow(/not allow-listed/i);
    }
  });
});
