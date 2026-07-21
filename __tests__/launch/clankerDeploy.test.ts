import { describe, it, expect, vi, beforeEach } from "vitest";

const deployMock = vi.fn();
vi.mock("clanker-sdk/v4", () => ({
  Clanker: class {
    deploy = deployMock;
  },
}));

import { deployClankerToken } from "@/lib/launch/clankerDeploy";

const TOKEN = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TX = "0xbbbb";
const clients = { walletClient: {}, publicClient: {} };
// minimal cast — the executor never inspects the config, it just forwards it
const cfg = { name: "T", symbol: "T" } as never;

describe("deployClankerToken", () => {
  beforeEach(() => deployMock.mockReset());

  it("returns tokenAddress + txHash from a successful deploy", async () => {
    deployMock.mockResolvedValue({
      txHash: TX,
      waitForTransaction: async () => ({ address: TOKEN }),
    });
    const res = await deployClankerToken(cfg, clients);
    expect(res).toEqual({ tokenAddress: TOKEN, txHash: TX });
  });

  it("handles the { value: { address } } result shape", async () => {
    deployMock.mockResolvedValue({
      txHash: TX,
      waitForTransaction: async () => ({ value: { address: TOKEN } }),
    });
    const res = await deployClankerToken(cfg, clients);
    expect(res.tokenAddress).toBe(TOKEN);
  });

  it("throws when the SDK returns an error", async () => {
    deployMock.mockResolvedValue({ error: { message: "insufficient funds" } });
    await expect(deployClankerToken(cfg, clients)).rejects.toThrow(/insufficient funds/);
  });

  it("throws when confirmation yields no address", async () => {
    deployMock.mockResolvedValue({ txHash: TX, waitForTransaction: async () => ({}) });
    await expect(deployClankerToken(cfg, clients)).rejects.toThrow(/did not return a token address/);
  });
});
