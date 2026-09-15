/**
 * buildSponsoredTokenRow × the numeraire allow-list.
 *
 * This builder writes the `paired_token` column for every gas-sponsored launch.
 * That column is what /api/pool-info and /api/pool-key rebuild the traded pool
 * key from, so an un-allow-listed value here is a poisoned pool for buyers.
 */
import { describe, it, expect } from "vitest";
import { buildSponsoredTokenRow } from "../buildSponsoredTokenRow";
import { NVDA_ROBINHOOD, WETH_BASE, WETH_ROBINHOOD } from "../numeraires";
import { computePoolId, DYNAMIC_FEE_FLAG, DEFAULT_TICK_SPACING } from "../poolId";
import { getChain } from "@/lib/chains/registry";

const CREATOR = ("0x" + "a".repeat(40)) as `0x${string}`;
const TOKEN = ("0x" + "b".repeat(40)) as `0x${string}`;
const TX = ("0x" + "c".repeat(64)) as `0x${string}`;

/** A real, liquid, deliberately NOT-allow-listed ERC20 (USDC on Base). */
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ATTACKER_TOKEN = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

function baseParams(chainId: number, numeraire?: string) {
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
    ...(numeraire !== undefined ? { numeraire } : {}),
  };
}

describe("buildSponsoredTokenRow — numeraire allow-list", () => {
  it("defaults to Base WETH when no numeraire is given", () => {
    expect(buildSponsoredTokenRow(baseParams(8453)).pairedToken).toBe(WETH_BASE);
  });

  it("regression: a default (WETH) Base launch is byte-identical to today's row", () => {
    // Every field except the nanoid `id` must be unchanged by the numeraire work.
    //
    // The two referral columns were added when the sponsored path was taught to
    // honour a referral. A launch WITHOUT one must still produce exactly today's
    // row, with both fields explicitly null — never absent, because the insert
    // would then omit the columns entirely.
    const { id: _a, ...row } = buildSponsoredTokenRow(baseParams(8453));
    expect(row).toEqual({
      referralCode: null,
      referrerWallet: null,
      userId: "user-1",
      tokenAddress: TOKEN.toLowerCase(),
      name: "Test",
      symbol: "TST",
      decimals: 18,
      totalSupply: "100000000000000000000000000000",
      txHash: TX,
      deployerAddress: CREATOR.toLowerCase(),
      tokenAdmin: CREATOR.toLowerCase(),
      originalAdmin: CREATOR.toLowerCase(),
      imageUrl: null,
      description: null,
      socialMediaUrls: null,
      protocol: "clanker",
      chainId: 8453,
      poolId: "0x" + "d".repeat(64),
      poolHook: row.poolHook,
      locker: row.locker,
      pairedToken: "0x4200000000000000000000000000000000000006",
      feeType: "dynamic",
      feeConfig: row.feeConfig,
      vaultAddress: null,
      vaultPercentage: null,
      vaultLockupSeconds: null,
      vaultVestingSeconds: null,
      startingMarketCapEth: null,
      rewardRecipients: [{ recipient: CREATOR, admin: CREATOR, bps: 4000 }],
      contextInterface: "tokens.fun",
      contextPlatform: "web",
      source: "website-sponsored",
      isVerified: false,
      isActive: true,
      creatorFarcasterFid: null,
      creatorFarcasterUsername: null,
      creatorTwitterHandle: null,
      creatorTwitterUserId: null,
    });
  });

  it("stores NVDA when NVDA is chosen on Base", () => {
    expect(buildSponsoredTokenRow(baseParams(4663, NVDA_ROBINHOOD)).pairedToken).toBe(NVDA_ROBINHOOD);
  });

  it("normalises casing — the stored column is always lower-case", () => {
    const mixed = "0xD0601CE157DB5BDC3162BBAC2A2C8AF5320D9EEC";
    expect(buildSponsoredTokenRow(baseParams(4663, mixed)).pairedToken).toBe(NVDA_ROBINHOOD);
  });

  it("rejects a real-but-not-allow-listed ERC20 (USDC)", () => {
    expect(() => buildSponsoredTokenRow(baseParams(4663, USDC_BASE))).toThrow(/not allow-listed/i);
  });

  it("rejects an arbitrary attacker address and malformed input", () => {
    expect(() => buildSponsoredTokenRow(baseParams(4663, ATTACKER_TOKEN))).toThrow(
      /not allow-listed/i,
    );
    for (const bad of ["not-an-address", "0x123", "javascript:alert(1)", ""]) {
      expect(() => buildSponsoredTokenRow(baseParams(4663, bad))).toThrow();
    }
  });

  it("rejects a Robinhood numeraire on Base (per-chain scoping)", () => {
    expect(() => buildSponsoredTokenRow(baseParams(8453, NVDA_ROBINHOOD))).toThrow(/not allow-listed/i);
  });

  it("derives poolId from the pool key when the route passes null (RPC lag)", () => {
    // The on-chain read can lag right after the mint; the column must still be
    // populated so charts/pool lookups resolve. Derivation must match the pool
    // the coin actually trades in: dynamic-fee flag (hook-controlled), 200 spacing,
    // sorted currencies, the chain's Clanker hook.
    const params = { ...baseParams(8453), poolId: null };
    const row = buildSponsoredTokenRow(params as never);
    const [c0, c1] =
      TOKEN.toLowerCase() < WETH_BASE.toLowerCase() ? [TOKEN, WETH_BASE] : [WETH_BASE, TOKEN];
    const expected = computePoolId(
      c0,
      c1,
      DYNAMIC_FEE_FLAG,
      DEFAULT_TICK_SPACING,
      getChain(8453).poolHook,
    );
    expect(row.poolId).toBe(expected);
  });

  it("keeps the route-supplied poolId verbatim when present (read stays authoritative)", () => {
    const row = buildSponsoredTokenRow(baseParams(8453));
    expect(row.poolId).toBe("0x" + "d".repeat(64));
  });

  it("still defaults to the chain's own WETH on Robinhood", () => {
    expect(buildSponsoredTokenRow(baseParams(4663)).pairedToken).toBe(WETH_ROBINHOOD);
  });
});

/**
 * The sponsored row must record the referral, or /api/referral/earnings — which
 * reads deployed_tokens.referrer_wallet — will never pay the referrer even when
 * their 500 bps position exists on-chain. That split is exactly the bug the
 * user-signed path had, and it is silent from both ends.
 */
describe("buildSponsoredTokenRow — referral", () => {
  it("records the resolved referrer and code", () => {
    const row = buildSponsoredTokenRow({
      ...baseParams(8453),
      referralCode: "mycode",
      referrerWallet: "0x" + "d".repeat(40),
    } as never);
    expect(row.referralCode).toBe("mycode");
    expect(row.referrerWallet).toBe("0x" + "d".repeat(40));
  });

  it("writes null, not undefined, when there is no referral", () => {
    const row = buildSponsoredTokenRow(baseParams(8453) as never);
    expect(row.referralCode).toBeNull();
    expect(row.referrerWallet).toBeNull();
  });
});
