import { describe, it, expect, vi, beforeEach } from "vitest";
import { WaitForTransactionReceiptTimeoutError } from "viem";

const TX = ("0x" + "c".repeat(64)) as `0x${string}`;
const TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const sdkDeploy = vi.fn();
vi.mock("clanker-sdk/v4", () => ({ Clanker: class { deploy = (...a: unknown[]) => sdkDeploy(...a); } }));

import { deployClankerToken } from "../clankerDeploy";
import { DeployAfterBroadcastError } from "../deployErrors";

const clients = { walletClient: {}, publicClient: {} };

describe("deployClankerToken", () => {
  beforeEach(() => sdkDeploy.mockReset());

  it("returns the token and hash once confirmed", async () => {
    sdkDeploy.mockResolvedValue({ txHash: TX, waitForTransaction: async () => ({ address: TOKEN }) });
    expect(await deployClankerToken({} as never, clients)).toEqual({ tokenAddress: TOKEN, txHash: TX });
  });

  it("a receipt timeout after broadcast throws DeployAfterBroadcastError carrying the hash", async () => {
    sdkDeploy.mockResolvedValue({
      txHash: TX,
      waitForTransaction: async () => { throw new WaitForTransactionReceiptTimeoutError({ hash: TX }); },
    });
    const err = await deployClankerToken({} as never, clients).catch((e) => e);
    expect(err).toBeInstanceOf(DeployAfterBroadcastError);
    expect(err.txHash).toBe(TX);
    expect(err.cause).toBeInstanceOf(WaitForTransactionReceiptTimeoutError);
  });

  it("a confirmation error or a missing token address after broadcast also carries the hash", async () => {
    sdkDeploy.mockResolvedValueOnce({ txHash: TX, waitForTransaction: async () => ({ error: { message: "reverted" } }) });
    let err = await deployClankerToken({} as never, clients).catch((e) => e);
    expect(err).toBeInstanceOf(DeployAfterBroadcastError);
    expect(err.txHash).toBe(TX);
    sdkDeploy.mockResolvedValueOnce({ txHash: TX, waitForTransaction: async () => ({}) });
    err = await deployClankerToken({} as never, clients).catch((e) => e);
    expect(err).toBeInstanceOf(DeployAfterBroadcastError);
    expect(err.txHash).toBe(TX);
  });

  it("a pre-broadcast SDK error is a plain error that keeps the underlying cause", async () => {
    const inner = new Error("The request timed out.");
    sdkDeploy.mockResolvedValue({ error: { message: "Something went wrong", error: inner } });
    const err = await deployClankerToken({} as never, clients).catch((e) => e);
    expect(err).not.toBeInstanceOf(DeployAfterBroadcastError);
    expect(err.cause).toBe(inner);
    expect(String(err)).toContain("The request timed out.");
  });
});
