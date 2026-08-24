/**
 * Server-side minting must not ride on a browser-facing RPC. The registry has to
 * resolve NEXT_PUBLIC_* first (it is the only var a browser can see), so these
 * modules — which only ever run server-side — put the server-only var ahead of it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const SERVER_URL = "https://server-only.example/rpc";
const PUBLIC_URL = "https://next-public.example/rpc";

async function freshChainRpc() {
  vi.resetModules();
  return await import("../chainRpc");
}

describe("chainRpcUrls", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());

  it("prefers the SERVER-only var over NEXT_PUBLIC for minting", async () => {
    vi.stubEnv("BASE_RPC_URL", SERVER_URL);
    vi.stubEnv("NEXT_PUBLIC_BASE_RPC_URL", PUBLIC_URL);
    const { chainRpcUrls } = await freshChainRpc();
    const urls = chainRpcUrls(8453);
    expect(urls[0]).toBe(SERVER_URL);
  });

  it("still includes the registry primary as a fallback", async () => {
    vi.stubEnv("BASE_RPC_URL", SERVER_URL);
    vi.stubEnv("NEXT_PUBLIC_BASE_RPC_URL", PUBLIC_URL);
    const { chainRpcUrls } = await freshChainRpc();
    expect(chainRpcUrls(8453)).toContain(PUBLIC_URL);
  });

  it("falls back to public endpoints, de-duplicated", async () => {
    const { chainRpcUrls } = await freshChainRpc();
    for (const chainId of [8453, 4663, 42161]) {
      const urls = chainRpcUrls(chainId);
      expect(urls.length, `chain ${chainId}`).toBeGreaterThan(0);
      expect(new Set(urls).size, `chain ${chainId} has duplicates`).toBe(urls.length);
      expect(urls.every((u) => typeof u === "string" && u.startsWith("http"))).toBe(true);
    }
  });

  it("covers every supported chain", async () => {
    const { chainRpcUrls } = await freshChainRpc();
    const { SUPPORTED_CHAIN_IDS } = await import("@/lib/chains/registry");
    for (const id of SUPPORTED_CHAIN_IDS) {
      expect(chainRpcUrls(id).length, `chain ${id} has no RPC`).toBeGreaterThan(0);
    }
  });
});
