import { describe, it, expect } from "vitest";
import { creditForHarvest, planFeeCollectionByChain } from "../clankerFeeCronPlan";
import {
  COIN_ROBINHOOD,
  NVDA_ROBINHOOD,
  USDG_ROBINHOOD,
  WETH_BASE,
  WETH_ROBINHOOD,
} from "../numeraires";

/**
 * The fee cron ran every active Clanker token through Base's numeraire table:
 *
 *   planClankerClaims(tokens, 8453)
 *   resolveClankerFeeToken(8453, t.pairedToken)
 *
 * `deployed_tokens.chain_id` exists and was simply never read. For a Robinhood
 * COIN-paired launch, `getNumeraire(8453, "0x6330…")` finds nothing, so the token
 * was counted `harvestFailed` and skipped — its `collectRewards(token)` never ran.
 *
 * That call is not optional on Robinhood. Coins on Clanker's OLD locker
 * (0x290F73…) get fees swept into the FeeLocker automatically during a swap, but
 * every coin we deploy now uses the NEW locker (0xE4910b09…, see
 * lib/chains/registry.ts) whose in-swap hook path is a no-op — verified on-chain:
 * 17,927 gas and no transfer, versus 951,834 gas and a real multi-position sweep
 * when `collectRewards` is called explicitly. So on Robinhood the cron is the
 * ONLY path, and it never ran there. No Robinhood creator has been able to
 * collect fees since that locker migration.
 *
 * This is not a numeraire-feature bug: it strands WETH-paired Robinhood coins
 * exactly the same way.
 */
const BASE = 8453;
const ROBINHOOD = 4663;
const RECIP_A = "0x1111111111111111111111111111111111111111";
const RECIP_B = "0x2222222222222222222222222222222222222222";

const tok = (
  tokenAddress: string,
  chainId: number | null | undefined,
  pairedToken: string | null,
  recipient = RECIP_A,
) => ({ tokenAddress, chainId, pairedToken, rewardRecipients: [{ recipient }] });

describe("planFeeCollectionByChain", () => {
  it("plans a Robinhood COIN-paired token against Robinhood, not Base", () => {
    // The whole bug in one assertion: resolved on 8453 this is an unknown pair
    // and the token is skipped; resolved on 4663 it is a real COIN bucket.
    const work = planFeeCollectionByChain([tok("0xaaa", ROBINHOOD, COIN_ROBINHOOD)]);
    const rh = work.find((w) => w.chainId === ROBINHOOD)!;
    expect(rh).toBeDefined();
    expect(rh.unknownPairs).toEqual([]);
    expect(rh.targets.map((t) => t.feeToken.toLowerCase())).toContain(COIN_ROBINHOOD.toLowerCase());
  });

  it("gives each chain its own work item, and never mixes tokens between them", () => {
    const work = planFeeCollectionByChain([
      tok("0xaaa", ROBINHOOD, COIN_ROBINHOOD),
      tok("0xbbb", BASE, WETH_BASE, RECIP_B),
    ]);
    expect(work.map((w) => w.chainId).sort()).toEqual([ROBINHOOD, BASE].sort());
    const rh = work.find((w) => w.chainId === ROBINHOOD)!;
    const base = work.find((w) => w.chainId === BASE)!;
    expect(rh.tokens.map((t) => t.tokenAddress)).toEqual(["0xaaa"]);
    expect(base.tokens.map((t) => t.tokenAddress)).toEqual(["0xbbb"]);
    // A Base plan must never contain a Robinhood-only fee token.
    expect(base.targets.map((t) => t.feeToken.toLowerCase())).not.toContain(
      COIN_ROBINHOOD.toLowerCase(),
    );
  });

  it("treats a missing chain_id as Base, preserving today's behaviour for legacy rows", () => {
    for (const missing of [null, undefined]) {
      const work = planFeeCollectionByChain([tok("0xccc", missing, WETH_BASE)]);
      expect(work).toHaveLength(1);
      expect(work[0].chainId).toBe(BASE);
    }
  });

  it("still reports genuinely unknown pairs instead of guessing WETH", () => {
    const work = planFeeCollectionByChain([tok("0xddd", ROBINHOOD, "0xdeadbeef00000000000000000000000000000000")]);
    expect(work[0].unknownPairs).toEqual(["0xddd"]);
    expect(work[0].targets).toEqual([]);
  });

  it("plans a WETH-paired Robinhood coin too — this was never numeraire-specific", () => {
    const work = planFeeCollectionByChain([tok("0xeee", ROBINHOOD, WETH_ROBINHOOD)]);
    expect(work[0].chainId).toBe(ROBINHOOD);
    expect(work[0].targets.map((t) => t.feeToken.toLowerCase())).toContain(
      WETH_ROBINHOOD.toLowerCase(),
    );
  });

  it("skips chains with no tokens rather than emitting empty work", () => {
    expect(planFeeCollectionByChain([])).toEqual([]);
  });
});

/**
 * Each token must be harvested through the locker that actually holds ITS
 * positions. Verified on-chain — calling the wrong one reverts outright:
 *
 *   old-locker coin -> new locker  REVERT
 *   old-locker coin -> old locker  OK
 *   $TEST (new)     -> new locker  OK
 *   $TEST (new)     -> old locker  REVERT
 *
 * So a single `getChain(chainId).clankerLocker` cannot serve a fleet that spans
 * Clanker's migration, and most of ours predates it.
 */
import {
  lockerCandidates,
  pickLocker,
  CLANKER_LOCKER_ROBINHOOD_LEGACY,
  CLANKER_LOCKER_BASE_LEGACY,
} from "../clankerFeeCronPlan";
import { getChain } from "@/lib/chains/registry";

describe("locker resolution across Clanker's migration", () => {
  it("offers both Robinhood lockers, current one first", () => {
    const c = lockerCandidates(4663).map((a) => a.toLowerCase());
    expect(c[0]).toBe(getChain(4663).clankerLocker.toLowerCase());
    expect(c).toContain(CLANKER_LOCKER_ROBINHOOD_LEGACY.toLowerCase());
    expect(c).toHaveLength(2);
  });

  it("offers both Base lockers, current one first", () => {
    // clanker-sdk 4.2.19 (PR #97) moved Base's deploy target; the pre-bump August
    // fleet still lives on the legacy locker, so both must be tried, current-first.
    const c = lockerCandidates(8453).map((a) => a.toLowerCase());
    expect(c[0]).toBe(getChain(8453).clankerLocker.toLowerCase());
    expect(c).toContain(CLANKER_LOCKER_BASE_LEGACY.toLowerCase());
    expect(c).toHaveLength(2);
  });

  it("leaves chains without a known migration on a single locker", () => {
    for (const id of [42161]) {
      expect(lockerCandidates(id).map((a) => a.toLowerCase())).toEqual([
        getChain(id).clankerLocker.toLowerCase(),
      ]);
    }
  });

  it("picks the first locker whose collectRewards simulates cleanly", async () => {
    const tried: string[] = [];
    const picked = await pickLocker(4663, "0xtok", async (locker) => {
      tried.push(locker.toLowerCase());
      return locker.toLowerCase() === CLANKER_LOCKER_ROBINHOOD_LEGACY.toLowerCase();
    });
    expect(picked?.toLowerCase()).toBe(CLANKER_LOCKER_ROBINHOOD_LEGACY.toLowerCase());
    // Must have tried the current locker first, then fallen back.
    expect(tried[0]).toBe(getChain(4663).clankerLocker.toLowerCase());
  });

  it("stops at the first success instead of simulating every candidate", async () => {
    let calls = 0;
    await pickLocker(4663, "0xtok", async () => {
      calls++;
      return true;
    });
    expect(calls).toBe(1); // metered eth_calls — do not probe what we do not need
  });

  it("returns null when no locker accepts the token, rather than guessing", async () => {
    // Guessing would send a real tx that reverts and burns gas every cron run.
    expect(await pickLocker(4663, "0xtok", async () => false)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*                        creditForHarvest                                     */
/* -------------------------------------------------------------------------- */

/**
 * What a harvest is worth to `deployed_tokens.lifetime_fees_weth`.
 *
 * That column is WETH-DENOMINATED wei. Before this, any non-WETH harvest was
 * dropped on the floor and merely counted as `harvestedNonWethUnattributed`,
 * because adding raw NVDA (or raw USDG) to a wei column is a units bug. The
 * consequence was that a non-WETH-paired coin reported $0 lifetime revenue
 * forever — survivable while the only such pairings were three thin equities,
 * not survivable now that USDG is admitted and is the chain's deepest asset.
 *
 * Converting to the ETH equivalent is what the column already means, so no
 * schema change is needed. The rule that matters: an unpriceable harvest must
 * return null so the caller SKIPS the write. Writing 0 would be worse than the
 * bug it replaces — it is indistinguishable from "earned nothing".
 */
describe("creditForHarvest", () => {
  const WETH_RH = WETH_ROBINHOOD.toLowerCase();

  it("credits a WETH harvest at face value, with no price lookup", async () => {
    const priced = await creditForHarvest({
      chainId: ROBINHOOD,
      feeToken: WETH_RH,
      chainWethLc: WETH_RH,
      realizedRaw: BigInt("5000000000000000"),
      priceNumeraire: async () => {
        throw new Error("must not price WETH");
      },
    });
    expect(priced).toBe(BigInt("5000000000000000"));
  });

  it("converts a USDG harvest into its ETH equivalent", async () => {
    const credit = await creditForHarvest({
      chainId: ROBINHOOD,
      feeToken: USDG_ROBINHOOD,
      chainWethLc: WETH_RH,
      // 1,234.56 USDG at 6 decimals
      realizedRaw: BigInt("1234560000"),
      priceNumeraire: async () => ({ ethPerUnit: 1 / 1910.44, method: "v4-twap", samples: 6 }),
    });
    expect(credit).not.toBeNull();
    expect(Number(credit) / 1e18).toBeCloseTo(1234.56 / 1910.44, 9);
  });

  /** The 10^12 trap: USDG's raw amount must be read at 6 decimals, not 18. */
  it("reads the USDG harvest at SIX decimals", async () => {
    const credit = (await creditForHarvest({
      chainId: ROBINHOOD,
      feeToken: USDG_ROBINHOOD,
      chainWethLc: WETH_RH,
      realizedRaw: BigInt("1000000"), // one whole USDG
      priceNumeraire: async () => ({ ethPerUnit: 1, method: "v4-twap", samples: 6 }),
    })) as bigint;
    // One whole unit at a 1:1 ratio is exactly 1e18 wei.
    expect(credit).toBe(BigInt("1000000000000000000"));
  });

  it("credits an NVDA harvest too — this was never USDG-specific", async () => {
    const credit = await creditForHarvest({
      chainId: ROBINHOOD,
      feeToken: NVDA_ROBINHOOD,
      chainWethLc: WETH_RH,
      realizedRaw: BigInt("1000000000000000000"),
      priceNumeraire: async () => ({ ethPerUnit: 0.1, method: "v4-twap", samples: 6 }),
    });
    expect(Number(credit) / 1e18).toBeCloseTo(0.1, 12);
  });

  it("returns null — never 0 — when the numeraire cannot be priced", async () => {
    expect(
      await creditForHarvest({
        chainId: ROBINHOOD,
        feeToken: USDG_ROBINHOOD,
        chainWethLc: WETH_RH,
        realizedRaw: BigInt("1000000"),
        priceNumeraire: async () => null,
      }),
    ).toBeNull();
  });

  it("returns null when the fee token is not on the allow-list at all", async () => {
    expect(
      await creditForHarvest({
        chainId: ROBINHOOD,
        feeToken: "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
        chainWethLc: WETH_RH,
        realizedRaw: BigInt("1000000"),
        priceNumeraire: async () => ({ ethPerUnit: 1, method: "v4-twap", samples: 6 }),
      }),
    ).toBeNull();
  });

  it("returns null when pricing throws, rather than letting the cron die", async () => {
    expect(
      await creditForHarvest({
        chainId: ROBINHOOD,
        feeToken: USDG_ROBINHOOD,
        chainWethLc: WETH_RH,
        realizedRaw: BigInt("1000000"),
        priceNumeraire: async () => {
          throw new Error("rpc down");
        },
      }),
    ).toBeNull();
  });

  it("credits zero as zero without pricing anything", async () => {
    expect(
      await creditForHarvest({
        chainId: ROBINHOOD,
        feeToken: USDG_ROBINHOOD,
        chainWethLc: WETH_RH,
        realizedRaw: BigInt(0),
        priceNumeraire: async () => {
          throw new Error("must not price a zero harvest");
        },
      }),
    ).toBe(BigInt(0));
  });
});
