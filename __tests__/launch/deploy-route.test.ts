import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { getTransactionCount, deployClankerToken } = vi.hoisted(() => ({
  getTransactionCount: vi.fn(),
  deployClankerToken: vi.fn(),
}));

vi.mock("viem", async (orig) => {
  const real = await orig<typeof import("viem")>();
  return {
    ...real,
    createPublicClient: () => ({
      getTransactionCount,
      readContract: vi.fn(async () => {
        throw new Error("no read in tests");
      }),
    }),
    createWalletClient: () => ({}),
  };
});
vi.mock("@/lib/launch/clankerDeploy", () => ({ deployClankerToken }));
vi.mock("@/lib/server/clankerPool", () => ({ readClankerPoolId: vi.fn(async () => "0x" + "1".repeat(64)) }));
vi.mock("@/db", () => {
  const chain = () => {
    const q: Record<string, unknown> = {};
    for (const k of ["from", "where", "orderBy"]) q[k] = () => q;
    q.limit = async () => [];
    return q;
  };
  return {
    db: {
      select: () => chain(),
      insert: () => ({ values: () => Object.assign(Promise.resolve(), { returning: async () => [] }) }),
    },
  };
});

import { getAddress } from "viem";
import { POST } from "@/app/api/v1/deploy/route";

const KEY = "earnkit-test-key";
const SAFE = "0x" + "5".repeat(40);
// A real address in a mixed case that fails EIP-55: accepted by isAddress(strict:false), rejected by encoders.
const CHECKSUMMED = getAddress("0x" + "ab12cd34ef".repeat(4));
const BAD_CASE = "0x" + CHECKSUMMED.slice(2).replace(/[a-f]/, (c) => c.toUpperCase());

const call = (body: Record<string, unknown>) =>
  POST(
    new Request("https://tokens.fun/api/v1/deploy", {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Meal", symbol: "MEAL", tokenURI: "https://earnkit.com/m.json", ...body }),
    }) as never,
  );

describe("POST /api/v1/deploy pre-mint failures", () => {
  beforeEach(() => {
    vi.stubEnv("EARNKIT_DEPLOY_API_KEY", KEY);
    vi.stubEnv("TOKENS_GAS_WALLET_PRIVATE_KEY", "0x" + "1".repeat(64));
    vi.stubEnv("EARNKIT_SAFE", SAFE);
    getTransactionCount.mockReset();
    deployClankerToken.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("an RPC error in the pending-tx check is a retryable 503, nothing minted", async () => {
    getTransactionCount.mockRejectedValue(new Error("rpc down"));
    const res = await call({ creatorWallet: CHECKSUMMED });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "Server configuration error",
      message: "Base RPC unavailable",
      minted: false,
    });
    expect(deployClankerToken).not.toHaveBeenCalled();
  });

  it("a creator wallet with a bad checksum is normalised before the deploy", async () => {
    expect(BAD_CASE).not.toBe(CHECKSUMMED);
    getTransactionCount.mockResolvedValue(7);
    deployClankerToken.mockResolvedValue({ tokenAddress: "0x" + "c".repeat(40), txHash: "0x" + "d".repeat(64) });
    const res = await call({ creatorWallet: BAD_CASE });
    expect(res.status).toBe(200);
    const config = deployClankerToken.mock.calls[0][0];
    expect(config.tokenAdmin).toBe(CHECKSUMMED);
    expect(JSON.stringify(config)).not.toContain(BAD_CASE);
  });
});
