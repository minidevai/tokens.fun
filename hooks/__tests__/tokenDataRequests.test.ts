import { describe, it, expect } from "vitest";
import { buildTokenDataRequests } from "@/hooks/tokenDataRequests";

const ADDR = "0xd282cb452e1b979f84dcd0d93027919452e754cb";

describe("buildTokenDataRequests", () => {
  it("requests vault info and dev buy", () => {
    const urls = buildTokenDataRequests(ADDR, 8453);
    expect(urls.some((u) => u.startsWith("/api/vault-info?"))).toBe(true);
    expect(urls.some((u) => u.startsWith("/api/dev-buy?"))).toBe(true);
  });

  it("passes the token address and chain to each request", () => {
    const urls = buildTokenDataRequests(ADDR, 42161);
    for (const url of urls) expect(url).toContain(ADDR);
    expect(urls.find((u) => u.startsWith("/api/vault-info?"))).toContain(
      "chainId=42161",
    );
  });

  it("never requests the metered holders or token-data routes", () => {
    // Regression guard. /api/holders costs 2 Moralis calls per request on
    // Base and Arbitrum; /api/token-data fans out to DexScreener + Blockscout.
    // Both routes are deleted — reintroducing either call must fail here.
    const urls = buildTokenDataRequests(ADDR, 8453);
    expect(urls.some((u) => u.includes("/api/holders"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/token-data"))).toBe(false);
  });

  it("requests exactly the two surviving endpoints", () => {
    expect(buildTokenDataRequests(ADDR, 8453)).toHaveLength(2);
  });
});
