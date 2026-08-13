/**
 * buildClankerConfig × the numeraire allow-list.
 *
 * The numeraire decides the Uniswap v4 pool key a launch is created against, so
 * it is a money-surface input. buildClankerConfig is the ONLY place the deploy
 * config's `pool.pairedToken` is set — if a non-allow-listed address can reach
 * it, a coin can be minted against a pool of the caller's choosing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { buildClankerConfig, type ClankerLaunchInput } from "../clankerConfig";
import type { ClankerRewardRecipient } from "../clankerRewards";
import { NVDA_ROBINHOOD, WETH_BASE, WETH_ROBINHOOD } from "../numeraires";

const ADDR_A = "0x1111111111111111111111111111111111111111" as const;
const ADDR_B = "0x2222222222222222222222222222222222222222" as const;

/** A real, liquid, deliberately NOT-allow-listed ERC20 (USDC on Base). */
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const ATTACKER_TOKEN = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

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

describe("buildClankerConfig — numeraire allow-list", () => {
  it("defaults to the WETH sugar literal when no numeraire is given (byte-identical to today)", () => {
    const cfg = buildClankerConfig(baseInput());
    expect(cfg.pool?.pairedToken).toBe("WETH");
  });

  it("keeps the WETH sugar literal when WETH is passed explicitly (any casing)", () => {
    expect(buildClankerConfig(baseInput({ numeraire: WETH_BASE })).pool?.pairedToken).toBe("WETH");
    expect(
      buildClankerConfig(baseInput({ numeraire: WETH_BASE.toUpperCase().replace("0X", "0x") }))
        .pool?.pairedToken,
    ).toBe("WETH");
  });

  it("pairs against NVDA's raw address when NVDA is chosen on Base", () => {
    const cfg = buildClankerConfig(
      baseInput({ chainId: 4663, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: 1 / 1_446_967_679 }),
    );
    expect(cfg.pool?.pairedToken).toBe(NVDA_ROBINHOOD);
  });

  it("refuses a non-WETH numeraire with no price, instead of using the WETH tick", () => {
    // Regression for a real mainnet mispricing: without a price the SDK's
    // WETH-calibrated default tick applied, and the coin opened at ~$0.000013.
    expect(() =>
      buildClankerConfig(baseInput({ chainId: 4663, numeraire: NVDA_ROBINHOOD })),
    ).toThrow(/ethPerNumeraireUnit/i);
  });

  it("rejects a real-but-not-allow-listed ERC20 (USDC)", () => {
    expect(() => buildClankerConfig(baseInput({ numeraire: USDC_BASE }))).toThrow(
      /not allow-listed/i,
    );
  });

  it("rejects an arbitrary attacker-supplied address", () => {
    expect(() => buildClankerConfig(baseInput({ numeraire: ATTACKER_TOKEN }))).toThrow(
      /not allow-listed/i,
    );
  });

  it("rejects malformed input", () => {
    for (const bad of ["not-an-address", "0x123", "javascript:alert(1)", "", " "]) {
      expect(() => buildClankerConfig(baseInput({ numeraire: bad }))).toThrow();
    }
  });

  it("rejects a Robinhood numeraire on every other chain (per-chain scoping)", () => {
    for (const chainId of [8453, 42161]) {
      expect(() =>
        buildClankerConfig(baseInput({ chainId, numeraire: NVDA_ROBINHOOD })),
      ).toThrow(/not allow-listed/i);
    }
  });

  it("leaves everything outside the pool untouched for a non-default numeraire", () => {
    const weth = buildClankerConfig(baseInput({ chainId: 4663 }));
    const mini = buildClankerConfig(
      baseInput({ chainId: 4663, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: 1 / 1_446_967_679 }),
    );
    expect({ ...mini, pool: undefined }).toEqual({ ...weth, pool: undefined });
  });

  it("REPRICES the curve for NVDA — positions must NOT match WETH's", () => {
    // This previously asserted the positions were equal, which locked in the bug:
    // an unshifted curve against a numeraire worth 1/1.4bn of an ETH opened a real
    // Base launch at ~$0.000013 instead of ~$18.6K. Same shape, different place.
    const weth = buildClankerConfig(baseInput({ chainId: 4663 }));
    const mini = buildClankerConfig(
      baseInput({ chainId: 4663, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: 1 / 1_446_967_679 }),
    );
    const w = weth.pool!.positions as Array<any>;
    const m = mini.pool!.positions as Array<any>;
    expect(m).not.toEqual(w);
    m.forEach((p, i) => {
      expect(p.tickUpper - p.tickLower).toBe(w[i].tickUpper - w[i].tickLower); // shape kept
      expect(p.positionBps).toBe(w[i].positionBps);
      expect(p.tickLower).toBeGreaterThan(w[i].tickLower); // cheaper numeraire => higher ticks
    });
  });
});

/**
 * Tick-math guard. We never pass a starting tick — the SDK's default is
 * calibrated for an 18-decimal numeraire. A 6-decimal numeraire through this
 * path would silently launch at a price off by 10^12, so it must be refused
 * rather than quietly mispriced. No such entry exists in the allow-list today,
 * so the registry is stubbed to prove the guard is reachable.
 */
describe("buildClankerConfig — non-18-decimal numeraire", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.doUnmock("../numeraires"));

  it("refuses a 6-decimal numeraire instead of launching at a wrong tick", async () => {
    const six = {
      address: USDC_BASE,
      symbol: "USDC",
      decimals: 6,
      chainId: 4663,
      status: "experimental" as const,
      priceSource: { kind: "fiat-peg" as const, usd: 1 },
    };
    vi.doMock("../numeraires", () => ({
      assertAllowedNumeraire: () => six,
      defaultNumeraire: () => six,
      getNumeraire: () => six,
      isAllowedNumeraire: () => true,
      listNumeraires: () => [six],
    }));
    const { buildClankerConfig: build } = await import("../clankerConfig");
    expect(() => build(baseInput({ numeraire: USDC_BASE }))).toThrow(/18 decimals/i);
  });
});
