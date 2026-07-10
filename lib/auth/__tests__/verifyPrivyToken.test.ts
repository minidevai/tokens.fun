import { describe, it, expect, vi, beforeEach } from "vitest";

const mockVerifyAuthToken = vi.fn();
const mockGetUser = vi.fn();

vi.mock("@privy-io/server-auth", () => {
  return {
    PrivyClient: class {
      verifyAuthToken = mockVerifyAuthToken;
      getUser = mockGetUser;
    },
  };
});

// Must import AFTER vi.mock
const { verifyPrivyToken } = await import("../verifyPrivyToken");

describe("verifyPrivyToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null for missing auth header", async () => {
    expect(await verifyPrivyToken(null)).toBeNull();
  });

  it("returns null for non-Bearer header", async () => {
    expect(await verifyPrivyToken("Basic abc123")).toBeNull();
  });

  it("returns null when JWT verification fails", async () => {
    mockVerifyAuthToken.mockRejectedValue(new Error("Invalid token"));
    expect(await verifyPrivyToken("Bearer invalid-token")).toBeNull();
  });

  it("returns verified user with wallet + twitter + farcaster", async () => {
    mockVerifyAuthToken.mockResolvedValue({ userId: "did:privy:user123" });
    mockGetUser.mockResolvedValue({
      id: "did:privy:user123",
      linkedAccounts: [
        { type: "wallet", chainType: "ethereum", address: "0xABC123" },
        { type: "twitter_oauth", username: "alice", subject: "12345" },
        { type: "farcaster", fid: 999, username: "alice.fc", displayName: "Alice" },
      ],
    });

    const result = await verifyPrivyToken("Bearer valid-token");
    expect(result).toEqual({
      privyUserId: "did:privy:user123",
      walletAddress: "0xabc123",
      linkedWalletAddresses: ["0xabc123"],
      linkedTwitter: { username: "alice", subject: "12345" },
      linkedFarcaster: { fid: 999, username: "alice.fc", displayName: "Alice" },
    });
  });

  it("returns user with wallet only (no socials)", async () => {
    mockVerifyAuthToken.mockResolvedValue({ userId: "did:privy:user456" });
    mockGetUser.mockResolvedValue({
      id: "did:privy:user456",
      linkedAccounts: [
        { type: "wallet", chainType: "ethereum", address: "0xDEF456" },
      ],
    });

    const result = await verifyPrivyToken("Bearer valid-token");
    expect(result?.walletAddress).toBe("0xdef456");
    expect(result?.linkedWalletAddresses).toEqual(["0xdef456"]);
    expect(result?.linkedTwitter).toBeUndefined();
    expect(result?.linkedFarcaster).toBeUndefined();
  });

  it("returns all linked Ethereum wallets, lowercased, in linkedAccounts order", async () => {
    mockVerifyAuthToken.mockResolvedValue({ userId: "did:privy:multi" });
    mockGetUser.mockResolvedValue({
      id: "did:privy:multi",
      linkedAccounts: [
        { type: "wallet", chainType: "ethereum", address: "0xAaA111" },
        { type: "wallet", chainType: "solana", address: "ignored-solana" },
        { type: "wallet", chainType: "ethereum", address: "0xBBB222" },
        { type: "twitter_oauth", username: "alice", subject: "1" },
      ],
    });

    const result = await verifyPrivyToken("Bearer valid-token");
    expect(result?.walletAddress).toBe("0xaaa111");
    expect(result?.linkedWalletAddresses).toEqual(["0xaaa111", "0xbbb222"]);
  });

  it("returns empty linkedWalletAddresses when no Ethereum wallet is linked", async () => {
    mockVerifyAuthToken.mockResolvedValue({ userId: "did:privy:nowallet" });
    mockGetUser.mockResolvedValue({
      id: "did:privy:nowallet",
      linkedAccounts: [
        { type: "twitter_oauth", username: "alice", subject: "1" },
      ],
    });

    const result = await verifyPrivyToken("Bearer valid-token");
    expect(result?.walletAddress).toBeNull();
    expect(result?.linkedWalletAddresses).toEqual([]);
  });
});
