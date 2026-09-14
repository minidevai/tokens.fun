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
import { NVDA_ROBINHOOD, USDG_ROBINHOOD, WETH_BASE, WETH_ROBINHOOD } from "../numeraires";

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
/**
 * This suite used to assert that SIX decimals was refused, because at the time
 * no width but 18 had been exercised on-chain. Six is now a verified width
 * (USDG, fork-checked at Robinhood block 40310472), so the assertion moved to
 * the contract that still holds: a width nobody has run against a real fork
 * fails closed, regardless of the tick maths being decimals-correct on paper.
 */
describe("buildClankerConfig — unverified numeraire decimals", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.doUnmock("../numeraires"));

  it("refuses an unverified decimals width instead of launching at a wrong tick", async () => {
    // 12 is a width no fork has exercised (18/6/8 are the verified set), so the
    // guard must fail closed. (8 is now verified — see the Base Coinbase-stock work.)
    const twelve = {
      address: USDC_BASE,
      symbol: "FAKE12",
      decimals: 12,
      chainId: 4663,
      status: "experimental" as const,
      priceSource: { kind: "fiat-peg" as const, usd: 1 },
    };
    vi.doMock("../numeraires", () => ({
      assertAllowedNumeraire: () => twelve,
      defaultNumeraire: () => twelve,
      getNumeraire: () => twelve,
      isAllowedNumeraire: () => true,
      listNumeraires: () => [twelve],
      listLiveNumeraires: () => [twelve],
    }));
    const { buildClankerConfig: build } = await import("../clankerConfig");
    expect(() => build(baseInput({ numeraire: USDC_BASE }))).toThrow(
      /12 decimals.*only been verified/i,
    );
  });
});

/**
 * USDG is the first non-18-decimal numeraire.
 *
 * The decimals guard here used to reject everything but 18 because no other
 * width had been exercised on-chain. It now admits a VERIFIED set. The values
 * asserted below are not derived in the test — they were measured on an anvil
 * fork of Robinhood mainnet at block 40310472 across six real Clanker deploys,
 * which opened at $18,800 against a $18,858 target in both address orderings.
 *
 * Pinning the exact tick is the whole point. Declaring USDG as 18 decimals
 * instead of 6 produces tick -155000 rather than -431200: a ~10^12x mispricing
 * that is inside Uniswap's bounds, spacing-aligned, and completely silent.
 */
describe("buildClankerConfig — USDG (6 decimals) on Robinhood", () => {
  const ETH_PER_USDG = 1 / 1910.44;

  function usdgInput(overrides: Partial<ClankerLaunchInput> = {}): ClankerLaunchInput {
    return baseInput({
      chainId: 4663,
      numeraire: USDG_ROBINHOOD,
      ethPerNumeraireUnit: ETH_PER_USDG,
      ...overrides,
    });
  }

  it("no longer rejects a 6-decimal numeraire", () => {
    expect(() => buildClankerConfig(usdgInput())).not.toThrow();
  });

  it("pairs against the USDG address, not the WETH sugar", () => {
    expect(buildClankerConfig(usdgInput()).pool?.pairedToken).toBe(USDG_ROBINHOOD);
  });

  it("emits the fork-measured starting tick of -431200", () => {
    expect(buildClankerConfig(usdgInput()).pool?.tickIfToken0IsClanker).toBe(-431200);
  });

  it("translates the whole curve by -200800, preserving every position's width", () => {
    const positions = buildClankerConfig(usdgInput()).pool?.positions ?? [];
    expect(positions).toHaveLength(5);
    expect(positions[0]).toMatchObject({ tickLower: -431200, tickUpper: -414800 });
    expect(positions[4]).toMatchObject({ tickLower: -341800, tickUpper: -320800 });
    // Widths are unchanged from the Project curve.
    expect(positions.map((p) => p.tickUpper - p.tickLower)).toEqual([
      16400, 59000, 47000, 35000, 21000,
    ]);
  });

  it("keeps every position aligned to Clanker's tick spacing of 200", () => {
    const positions = buildClankerConfig(usdgInput()).pool?.positions ?? [];
    for (const p of positions) {
      // Negative ticks modulo a positive spacing produce -0 in JS, and toBe
      // uses Object.is, so normalise before comparing.
      expect(Math.abs(p.tickLower % 200)).toBe(0);
      expect(Math.abs(p.tickUpper % 200)).toBe(0);
    }
  });

  it("still refuses to launch against USDG without a price", () => {
    expect(() =>
      buildClankerConfig(baseInput({ chainId: 4663, numeraire: USDG_ROBINHOOD })),
    ).toThrow(/requires ethPerNumeraireUnit/i);
  });

});
