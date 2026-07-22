import { describe, it, expect } from "vitest";
import { FEE_CONFIGS, POOL_POSITIONS } from "clanker-sdk";
import { buildClankerConfig } from "@/lib/launch/clankerConfig";
import { buildClankerRewardRecipients } from "@/lib/launch/clankerRewards";

const PLATFORM = "0x1111111111111111111111111111111111111111" as const;
const CREATOR = "0x2222222222222222222222222222222222222222" as const;
const MINI = "0x3333333333333333333333333333333333333333" as const;

const baseInput = () => ({
  name: "Test Token",
  symbol: "TEST",
  tokenURI: "ipfs://Qm-image",
  creator: CREATOR,
  recipients: buildClankerRewardRecipients({ platform: PLATFORM, creator: CREATOR, miniBuyback: MINI }),
});

describe("buildClankerConfig", () => {
  it("targets Base, WETH pool, Dynamic3 fees, creator as admin", () => {
    const c = buildClankerConfig(baseInput());
    expect(c.chainId).toBe(8453);
    expect(c.tokenAdmin).toBe(CREATOR);
    expect(c.pool?.pairedToken).toBe("WETH");
    expect(c.fees).toEqual(FEE_CONFIGS.Dynamic3);
    // Dynamic3 == MINI on-chain: base 1% (100*100=10000), max 3% (300*100=30000)
    expect((c.fees as { baseFee: number }).baseFee).toBe(100);
    expect((c.fees as { maxFee: number }).maxFee).toBe(300);
  });

  it("uses MINI's concentrated liquidity distribution (Project), not thin uniform (Standard)", () => {
    const c = buildClankerConfig(baseInput());
    // Project = 5 concentrated positions (matches MINI on-chain); Standard = 1 uniform position.
    expect(c.pool?.positions).toEqual(POOL_POSITIONS.Project);
    expect(c.pool?.positions).toHaveLength(5);
    expect(c.pool?.positions).not.toEqual(POOL_POSITIONS.Standard);
  });

  it("applies the aggressive anti-sniper fee by default (80% → 3% over 45s)", () => {
    const c = buildClankerConfig(baseInput());
    expect(c.sniperFees).toEqual({ startingFee: 800000, endingFee: 30000, secondsToDecay: 45 });
  });

  it("allows overriding the sniper fee", () => {
    const c = buildClankerConfig({ ...baseInput(), sniperFees: { startingFee: 300000, endingFee: 30000, secondsToDecay: 20 } });
    expect(c.sniperFees).toEqual({ startingFee: 300000, endingFee: 30000, secondsToDecay: 20 });
  });

  it("passes reward recipients through with token:Paired", () => {
    const c = buildClankerConfig(baseInput());
    expect(c.rewards?.recipients).toHaveLength(3);
    expect(c.rewards?.recipients.every((r) => r.token === "Paired")).toBe(true);
    expect(c.rewards?.recipients.map((r) => r.bps)).toEqual([5000, 4000, 1000]);
  });

  it("omits devBuy by default and includes it when ethAmount > 0", () => {
    expect(buildClankerConfig(baseInput()).devBuy).toBeUndefined();
    const withBuy = buildClankerConfig({ ...baseInput(), devBuyEth: 0.05 });
    expect(withBuy.devBuy).toEqual({ ethAmount: 0.05 });
  });

  it("builds a vault with seconds durations and enforces the 30% cap", () => {
    const c = buildClankerConfig({ ...baseInput(), vault: { percentage: 20, lockupDays: 30, vestingDays: 90 } });
    expect(c.vault).toMatchObject({ percentage: 20, lockupDuration: 30 * 86400, vestingDuration: 90 * 86400 });
    expect(() => buildClankerConfig({ ...baseInput(), vault: { percentage: 40, lockupDays: 30 } })).toThrow(/30/);
    expect(() => buildClankerConfig({ ...baseInput(), vault: { percentage: 20, lockupDays: 3 } })).toThrow(/7 days/);
  });

  it("rejects recipients that do not sum to 10000 bps", () => {
    const bad = [{ admin: PLATFORM, recipient: PLATFORM, bps: 9000, token: "Paired" as const }];
    expect(() => buildClankerConfig({ ...baseInput(), recipients: bad })).toThrow(/10000/);
  });
});
