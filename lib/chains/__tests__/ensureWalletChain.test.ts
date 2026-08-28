import { describe, it, expect, vi } from "vitest";
import { ensureWalletChain } from "@/lib/chains/ensureWalletChain";

const BASE_HEX = "0x2105";
const ROBINHOOD_HEX = "0x1237"; // 4663

/** Minimal EIP-1193 stub whose reported chain follows a successful switch/add. */
function makeProvider(
  startHex: string,
  opts: {
    switchError?: unknown;
    addError?: unknown;
    addDoesNotSelect?: boolean;
    /** Wallet rejects the switch until the chain has been added (the 4902 wallet). */
    switchOnlyAfterAdd?: boolean;
  } = {},
) {
  let currentHex = startHex;
  let added = false;
  const calls: { method: string; params?: unknown[] }[] = [];
  const request = vi.fn(async ({ method, params }: { method: string; params?: unknown[] }) => {
    calls.push({ method, params });
    if (method === "eth_chainId") return currentHex;
    if (method === "wallet_switchEthereumChain") {
      if (opts.switchOnlyAfterAdd && !added) throw { code: 4902 };
      if (opts.switchError) throw opts.switchError;
      currentHex = (params?.[0] as { chainId: string }).chainId;
      return null;
    }
    if (method === "wallet_addEthereumChain") {
      if (opts.addError) throw opts.addError;
      added = true;
      if (!opts.addDoesNotSelect) currentHex = (params?.[0] as { chainId: string }).chainId;
      return null;
    }
    return null;
  });
  return { provider: { request }, calls };
}

describe("ensureWalletChain", () => {
  it("does not prompt when the wallet is already on the target chain", async () => {
    const { provider, calls } = makeProvider(ROBINHOOD_HEX);
    await ensureWalletChain(provider, 4663);
    expect(calls.map((c) => c.method)).toEqual(["eth_chainId"]);
  });

  it("switches a Base wallet to Robinhood — not the other way round", async () => {
    const { provider, calls } = makeProvider(BASE_HEX);
    await ensureWalletChain(provider, 4663);
    const sw = calls.find((c) => c.method === "wallet_switchEthereumChain");
    expect(sw).toBeDefined();
    expect((sw!.params?.[0] as { chainId: string }).chainId).toBe(ROBINHOOD_HEX);
  });

  it("adds the chain when the wallet has never heard of it (4902)", async () => {
    const { provider, calls } = makeProvider(BASE_HEX, { switchError: { code: 4902 } });
    await ensureWalletChain(provider, 4663);
    const add = calls.find((c) => c.method === "wallet_addEthereumChain");
    expect(add).toBeDefined();
    const p = add!.params?.[0] as { chainId: string; chainName: string; rpcUrls: string[] };
    expect(p.chainId).toBe(ROBINHOOD_HEX);
    expect(p.chainName).toBe("Robinhood Chain");
    expect(p.rpcUrls[0]).toBeTruthy();
  });

  it("throws when the user rejects the switch", async () => {
    const { provider } = makeProvider(BASE_HEX, { switchError: { code: 4001 } });
    await expect(ensureWalletChain(provider, 4663)).rejects.toThrow(/Robinhood Chain/);
  });

  it("switches after adding, for wallets that register a chain without selecting it", async () => {
    // The wallet that has never heard of Robinhood: switch 4902s, add succeeds but
    // leaves the wallet on Base, and a second switch is what actually moves it.
    const { provider, calls } = makeProvider(BASE_HEX, {
      switchOnlyAfterAdd: true,
      addDoesNotSelect: true,
    });
    await expect(ensureWalletChain(provider, 4663)).resolves.toBeUndefined();
    const switches = calls.filter((c) => c.method === "wallet_switchEthereumChain");
    expect(switches).toHaveLength(2);
  });

  it("throws when adding the chain registers it but does not select it", async () => {
    const { provider } = makeProvider(BASE_HEX, { switchError: { code: 4902 }, addDoesNotSelect: true });
    await expect(ensureWalletChain(provider, 4663)).rejects.toThrow(/Robinhood Chain/);
  });

  it("throws when the chain is not in the registry rather than sending blind", async () => {
    const { provider } = makeProvider(BASE_HEX);
    await expect(ensureWalletChain(provider, 999999)).rejects.toThrow();
  });
});
