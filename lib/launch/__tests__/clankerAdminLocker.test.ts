/**
 * Reading reward positions across Clanker's Robinhood locker migration.
 *
 * THE BUG THIS EXISTS TO FIX
 * --------------------------
 * Clanker migrated its Robinhood LP locker at block 31083629. Coins launched
 * BEFORE that block keep their reward positions in the legacy locker
 * (0x290F735F…); coins launched after are in the current one (0xE4910b09…).
 *
 * `readClankerRewardPositions` read only `getChain(chainId).clankerLocker`, so
 * every pre-migration coin rendered "No reward positions found for this token"
 * on its admin page. Verified on-chain 2026-08-24:
 *
 *   $ELEVEN 0xc7C557b3…4b30  current -> empty      legacy -> 5000/4000/1000
 *   0x3322575c…f60d          current -> 5000/4000/1000   legacy -> empty
 *
 * WHY IT WAS INVISIBLE
 * --------------------
 * The current locker does not REVERT for an unknown token — it returns a fully
 * zeroed struct. So the `.catch(() => [])` in useClankerAdmin never fired and
 * nothing was ever logged. The read succeeded and honestly reported nothing.
 *
 * WHY IT COST MONEY
 * -----------------
 * `useClankerAdmin` derives the claim recipients FROM these positions, so an
 * empty list also emptied "claimable" and disabled "Claim for all". Fees these
 * coins had genuinely earned could not be claimed through the UI at all.
 *
 * `clankerFeeCronPlan.lockerCandidates()` already solved this for the fee cron.
 * These tests hold the admin read path to the same behaviour.
 */
import { describe, it, expect, vi } from "vitest";
import { readClankerRewardPositions } from "../clankerAdmin";
import { lockerCandidates, CLANKER_LOCKER_ROBINHOOD_LEGACY } from "../clankerFeeCronPlan";
import { getChain } from "@/lib/chains/registry";

const ROBINHOOD = 4663;
const BASE = 8453;
const TOKEN = "0xc7C557b39718BdCE7021f8e3581456d590964B30" as const;
const CURRENT = getChain(ROBINHOOD).clankerLocker.toLowerCase();
const LEGACY = CLANKER_LOCKER_ROBINHOOD_LEGACY.toLowerCase();

/** The zeroed struct the real locker returns for a token it does not hold. */
const EMPTY = {
  token: "0x0000000000000000000000000000000000000000",
  rewardBps: [] as number[],
  rewardAdmins: [] as string[],
  rewardRecipients: [] as string[],
};

const POPULATED = {
  token: TOKEN,
  rewardBps: [5000, 4000, 1000],
  rewardAdmins: [
    "0xc8A889577446153e28D42254B75238Ae31EC7D57",
    "0x9c37B6160F01A3cf045887ba830B252234CC82F8",
    "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1",
  ],
  rewardRecipients: [
    "0xc8A889577446153e28D42254B75238Ae31EC7D57",
    "0x9c37B6160F01A3cf045887ba830B252234CC82F8",
    "0x6DCeEAFA8b06977e5bD2F2D9B0cF949f640f47D1",
  ],
};

/** A client that serves `byLocker`, keyed lower-case, and records call order. */
function clientServing(byLocker: Record<string, unknown>) {
  const reads: string[] = [];
  const publicClient = {
    readContract: vi.fn(async ({ address }: { address: string }) => {
      reads.push(address.toLowerCase());
      const hit = byLocker[address.toLowerCase()];
      if (hit === undefined) throw new Error(`no stub for locker ${address}`);
      if (hit === "REVERT") throw new Error("execution reverted");
      return hit;
    }),
  };
  return { publicClient, reads };
}

describe("readClankerRewardPositions — Robinhood locker migration", () => {
  it("finds positions in the CURRENT locker without consulting the legacy one", async () => {
    const { publicClient, reads } = clientServing({ [CURRENT]: POPULATED, [LEGACY]: EMPTY });
    const pos = await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD);

    expect(pos.map((p) => p.bps)).toEqual([5000, 4000, 1000]);
    // Cost guard: the common case must not pay for a second metered read.
    expect(reads).toEqual([CURRENT]);
  });

  /** The actual regression: $ELEVEN and every other pre-migration coin. */
  it("falls back to the LEGACY locker when the current one returns empty", async () => {
    const { publicClient, reads } = clientServing({ [CURRENT]: EMPTY, [LEGACY]: POPULATED });
    const pos = await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD);

    expect(pos).toHaveLength(3);
    expect(pos.map((p) => p.bps)).toEqual([5000, 4000, 1000]);
    expect(pos[0].recipient).toBe(POPULATED.rewardRecipients[0]);
    expect(pos[0].admin).toBe(POPULATED.rewardAdmins[0]);
    expect(reads).toEqual([CURRENT, LEGACY]);
  });

  it("indexes positions from the locker that actually answered", async () => {
    const { publicClient } = clientServing({ [CURRENT]: EMPTY, [LEGACY]: POPULATED });
    const pos = await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD);
    expect(pos.map((p) => p.index)).toEqual([0, 1, 2]);
  });

  /** An empty struct is a legitimate answer, not an error, when nobody has it. */
  it("returns [] when no locker holds the token", async () => {
    const { publicClient, reads } = clientServing({ [CURRENT]: EMPTY, [LEGACY]: EMPTY });
    expect(await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD)).toEqual([]);
    expect(reads).toEqual([CURRENT, LEGACY]);
  });

  /** A reverting locker must not abort the search — the next one may hold it. */
  it("keeps searching when a locker reverts", async () => {
    const { publicClient } = clientServing({ [CURRENT]: "REVERT", [LEGACY]: POPULATED });
    const pos = await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD);
    expect(pos).toHaveLength(3);
  });

  it("returns [] rather than throwing when every locker reverts", async () => {
    const { publicClient } = clientServing({ [CURRENT]: "REVERT", [LEGACY]: "REVERT" });
    await expect(readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD)).resolves.toEqual([]);
  });

  /**
   * Base and Arbitrum have no migration, so they must stay single-locker. A
   * speculative fallback there would spend a metered eth_call per token for
   * nothing — the same reasoning lockerCandidates() already encodes.
   */
  it("never adds a second read on a chain with no legacy locker", async () => {
    const baseLocker = getChain(BASE).clankerLocker.toLowerCase();
    const { publicClient, reads } = clientServing({ [baseLocker]: EMPTY });
    expect(await readClankerRewardPositions(publicClient, TOKEN, BASE)).toEqual([]);
    expect(reads).toEqual([baseLocker]);
    expect(lockerCandidates(BASE)).toHaveLength(1);
  });

  it("tries exactly the lockers lockerCandidates() names, in that order", async () => {
    const { publicClient, reads } = clientServing({ [CURRENT]: EMPTY, [LEGACY]: EMPTY });
    await readClankerRewardPositions(publicClient, TOKEN, ROBINHOOD);
    expect(reads).toEqual(lockerCandidates(ROBINHOOD).map((a) => a.toLowerCase()));
  });
});
