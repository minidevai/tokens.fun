import { describe, it, expect } from "vitest";
import { attributeReceipt, listClaims, AttributionError, type RawLog } from "../attribution";
import launch from "./fixtures/base-launch.json";
import brick from "./fixtures/rh-brick.json";
import multi from "./fixtures/rh-multi.json";
import shared from "./fixtures/base-shared-addr.json";

const BASE = { feeLocker: "0xf3622742b1e446d92e45e22923ef11c2fcd55d68", lockers: ["0x63d2dfea64b3433f4071a98665bcd7ca14d93496", "0xffa37784d619f228d8b379d287a4d7282e500762"] };
const RH = { feeLocker: "0x88db2340be5991b2b5fca2baee39b5ce048cd70c", lockers: ["0x290f735f63824bb5836cde24a35f5103a5b5bc99", "0xe4910b09709423afafd995dd76d8a81cf9134a09"] };

type Fx = { logs: RawLog[]; rewards: Record<string, { recipients: string[]; currency0: string }> };
const run = (fx: Fx, chain: typeof BASE) =>
  attributeReceipt(fx.logs, { ...chain, configFor: (c) => fx.rewards[c.token] ?? null });
const sumBySlot = (deps: { token: string; slot: number; amount: bigint }[], token: string) =>
  deps.filter((d) => d.token === token).reduce<bigint[]>((acc, d) => { acc[d.slot] = (acc[d.slot] ?? BigInt(0)) + d.amount; return acc; }, []);

describe("attributeReceipt", () => {
  it("LAUNCH on Base: 6 deposits → slots 0/1/2 twice, 50/40/10", () => {
    const { deposits } = run(launch as Fx, BASE);
    expect(deposits.map((d) => d.slot)).toEqual([0, 1, 2, 0, 1, 2]);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("7600398108118470"), BigInt("6080318486494776"), BigInt("1520079621623695")]);
    expect(deposits[0].feeOwner).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
  });

  it("BRICK on Robinhood (NVDA-paired) verifies against rewards arrays", () => {
    const { deposits } = run(brick as Fx, RH);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("15151575663025"), BigInt("12121260530419"), BigInt("3030315132607")]);
  });

  it("multi-claim tx attributes each deposit to its own ClaimedRewards segment", () => {
    const fx = multi as Fx;
    const { deposits } = run(fx, RH);
    const claims = listClaims(fx.logs, RH.lockers);
    expect(claims.length).toBe(3);
    expect(new Set(deposits.map((d) => d.claimLogIndex)).size).toBe(claims.length);
    for (const d of deposits) {
      const claim = claims.find((c) => c.logIndex === d.claimLogIndex)!;
      expect(claim.token).toBe(d.token);
      expect(d.logIndex).toBeLessThan(d.claimLogIndex);
    }
  });

  it("same address in two slots still yields separate per-slot sums", () => {
    const { deposits } = run(shared as Fx, BASE);
    const token = deposits[0].token;
    expect(sumBySlot(deposits, token)).toEqual([BigInt("45754021521947"), BigInt("11438505380487")]);
  });

  it("skips tokens configFor rejects", () => {
    const { deposits } = attributeReceipt((launch as Fx).logs, { ...BASE, configFor: () => null });
    expect(deposits).toEqual([]);
  });

  it("throws when per-slot sums disagree with rewards arrays", () => {
    const fx = launch as Fx;
    const token = Object.keys(fx.rewards)[0];
    const bad = { ...fx.rewards[token], recipients: [...fx.rewards[token].recipients].reverse() };
    expect(() => attributeReceipt(fx.logs, { ...BASE, configFor: () => bad })).toThrow(AttributionError);
  });

  it("returns StoreTokens logs never followed by a ClaimedRewards as leftoverDeposits", () => {
    const fx = launch as Fx;
    const claimIdx = new Set(listClaims(fx.logs, BASE.lockers).map((c) => c.logIndex));
    const { deposits, leftoverDeposits } = run({ ...fx, logs: fx.logs.filter((l) => !claimIdx.has(l.logIndex)) }, BASE);
    expect(deposits).toEqual([]);
    expect(leftoverDeposits.map((l) => l.logIndex)).toEqual([138, 141, 144, 152, 154, 156]);
    expect(run(fx, BASE).leftoverDeposits).toEqual([]);
  });
});
