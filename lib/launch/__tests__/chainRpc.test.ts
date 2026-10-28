import { afterEach, describe, expect, it, vi } from "vitest";

describe("chainRpcUrls (Base)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("puts the server-only BASE_RPC_URL first, then public fallbacks, de-duplicated", async () => {
    vi.stubEnv("BASE_RPC_URL", "https://server.example/rpc");
    const { chainRpcUrls } = await import("../chainRpc");
    const urls = chainRpcUrls(8453);
    expect(urls[0]).toBe("https://server.example/rpc");
    expect(urls).toContain("https://mainnet.base.org");
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("refuses other chains", async () => {
    const { chainRpcUrls } = await import("../chainRpc");
    expect(() => chainRpcUrls(4663)).toThrow(/Unsupported/);
  });
});
