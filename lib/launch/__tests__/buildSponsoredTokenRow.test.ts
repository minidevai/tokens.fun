import { describe, it, expect } from "vitest";
import { buildSponsoredTokenRow } from "../buildSponsoredTokenRow";
import { FEE_CONFIGS } from "clanker-sdk";

const CREATOR = ("0x" + "a".repeat(40)) as `0x${string}`;
const GAS_WALLET = ("0x" + "f".repeat(40)) as `0x${string}`; // must NEVER be stored as deployer
const TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;

function baseParams(chainId: number) {
  return {
    chainId,
    userId: "user-1",
    tokenAddress: TOKEN,
    txHash: TX,
    creatorWallet: CREATOR,
    name: "Test",
    symbol: "TST",
    poolId: ("0x" + "d".repeat(64)) as `0x${string}`,
    rewardRecipients: [{ recipient: CREATOR, admin: CREATOR, bps: 4000 }],
  };
}

describe("buildSponsoredTokenRow", () => {
  it("stores the CREATOR (reward) wallet as deployer/admin, never the gas wallet", () => {
    const row = buildSponsoredTokenRow(baseParams(8453));
    expect(row.deployerAddress).toBe(CREATOR.toLowerCase());
    expect(row.tokenAdmin).toBe(CREATOR.toLowerCase());
    expect(row.originalAdmin).toBe(CREATOR.toLowerCase());
    // Sanity: the gas wallet address appears nowhere as an identity field.
    expect(row.deployerAddress).not.toBe(GAS_WALLET.toLowerCase());
  });

  it("uses Base chain-specific fields for chainId 8453", () => {
    const row = buildSponsoredTokenRow(baseParams(8453));
    expect(row.chainId).toBe(8453);
    expect(row.protocol).toBe("clanker");
    expect(row.feeType).toBe("dynamic");
    expect(row.feeConfig).toBe(FEE_CONFIGS.Dynamic3);
    // Base WETH + locker + hook from the registry.
    expect(row.pairedToken?.toLowerCase()).toBe(
      "0x4200000000000000000000000000000000000006",
    );
  });

  it("uses Robinhood chain-specific fields for chainId 4663", () => {
    const row = buildSponsoredTokenRow(baseParams(4663));
    expect(row.chainId).toBe(4663);
    expect(row.feeType).toBe("static");
    expect(row.feeConfig).toBe(FEE_CONFIGS.StaticBasic);
    // Robinhood WETH from the registry (differs from Base).
    expect(row.pairedToken?.toLowerCase()).toBe(
      "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
    );
  });

  it("carries through the deploy tx, pool id, and reward split", () => {
    const row = buildSponsoredTokenRow(baseParams(8453));
    expect(row.txHash).toBe(TX);
    expect(row.poolId).toBe(("0x" + "d".repeat(64)));
    expect(row.rewardRecipients).toEqual([{ recipient: CREATOR, admin: CREATOR, bps: 4000 }]);
    expect(row.tokenAddress).toBe(TOKEN);
    expect(row.userId).toBe("user-1");
  });

  it("marks the source as a sponsored website launch", () => {
    const row = buildSponsoredTokenRow(baseParams(8453));
    expect(row.source).toBe("website-sponsored");
    expect(row.contextPlatform).toBe("web");
  });
});
