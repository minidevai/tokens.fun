import { describe, it, expect } from "vitest";
import { buildClankerConfig, type ClankerLaunchInput } from "../clankerConfig";
import type { ClankerRewardRecipient } from "../clankerRewards";

const ADDR_A = "0x1111111111111111111111111111111111111111" as const;
const ADDR_B = "0x2222222222222222222222222222222222222222" as const;

const recipients: ClankerRewardRecipient[] = [
  { admin: ADDR_A, recipient: ADDR_A, bps: 5000, token: "Paired" },
  { admin: ADDR_B, recipient: ADDR_B, bps: 5000, token: "Paired" },
];

function baseInput(overrides: Partial<ClankerLaunchInput> = {}): ClankerLaunchInput {
  return {
    name: "Test",
    symbol: "TEST",
    tokenURI: "ipfs://x",
    creator: ADDR_A,
    recipients,
    ...overrides,
  };
}

describe("buildClankerConfig chainId", () => {
  it("defaults to Base (8453) when no chainId is given", () => {
    expect(buildClankerConfig(baseInput()).chainId).toBe(8453);
  });

  it("targets Robinhood (4663) when chainId is passed", () => {
    expect(buildClankerConfig(baseInput({ chainId: 4663 })).chainId).toBe(4663);
  });

  it("still pairs against WETH on Robinhood (SDK resolves the per-chain address)", () => {
    const cfg = buildClankerConfig(baseInput({ chainId: 4663 }));
    expect(cfg.pool?.pairedToken).toBe("WETH");
  });

  it("targets Arbitrum (42161) when chainId is passed", () => {
    expect(buildClankerConfig(baseInput({ chainId: 42161 })).chainId).toBe(42161);
  });

  it("uses DYNAMIC fees on Arbitrum (parity with Base)", () => {
    // Arbitrum's factory has the dynamic hook enabled (verified on-chain), so it
    // must select the dynamic fee preset + sniper fees — not the static preset.
    const cfg = buildClankerConfig(baseInput({ chainId: 42161 }));
    expect((cfg.fees as { type: string }).type).toBe("dynamic");
    expect(cfg.sniperFees).toBeDefined();
  });

  it("uses DYNAMIC fees on Base", () => {
    expect(
      (buildClankerConfig(baseInput({ chainId: 8453 })).fees as { type: string }).type,
    ).toBe("dynamic");
  });

  it("uses STATIC fees on Robinhood (dynamic hook not enabled there)", () => {
    expect(
      (buildClankerConfig(baseInput({ chainId: 4663 })).fees as { type: string }).type,
    ).toBe("static");
  });

  it("throws when reward recipients do not sum to 10000 bps", () => {
    expect(() =>
      buildClankerConfig(
        baseInput({ recipients: [{ admin: ADDR_A, recipient: ADDR_A, bps: 4000, token: "Paired" }] }),
      ),
    ).toThrow(/10000/);
  });
});
