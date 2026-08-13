import { describe, it, expect } from "vitest";
import { POOL_POSITIONS } from "clanker-sdk";
import { buildClankerConfig } from "../clankerConfig";
import { buildClankerRewardRecipients } from "../clankerRewards";
import { NVDA_ROBINHOOD, WETH_ROBINHOOD } from "../numeraires";
import { CLANKER_DEFAULT_START_TICK } from "../numeraireTick";

/**
 * A NVDA-paired launch must open at the SAME market cap a WETH launch does.
 *
 * Verified broken on Base mainnet before this fix: token
 * 0x1901C72D6a3391B18a89B6eb5A2aA43206Fb58b5 opened at 9.87 NVDA (~$0.000013)
 * where a WETH launch opens at 9.87 WETH (~$18.6K) — the SDK's default tick is a
 * raw price ratio and was applied to a numeraire worth 1/1.4bn of an ETH.
 */
const NVDA_ETH_PER_UNIT = 1 / 1_446_967_679;
const A = "0x1111111111111111111111111111111111111111" as const;

const base = {
  name: "T", symbol: "T", tokenURI: "ipfs://x", image: "ipfs://x", creator: A,
  recipients: buildClankerRewardRecipients({ platform: A, creator: A, miniBuyback: A }),
  chainId: 4663,
};

describe("buildClankerConfig — launch pricing per numeraire", () => {
  it("leaves a WETH launch byte-identical, with or without a price supplied", () => {
    // Assert against LITERALS, not against another buildClankerConfig call.
    // Comparing two calls that both take the isWeth branch is vacuous: any change
    // to that branch moves both sides equally. Mutation-proven — setting an
    // arbitrary tickIfToken0IsClanker on the WETH path passed the entire suite.
    const plain = buildClankerConfig({ ...base }).pool as Record<string, unknown>;
    const withWeth = buildClankerConfig({
      ...base,
      numeraire: WETH_ROBINHOOD,
      ethPerNumeraireUnit: 1,
    }).pool as Record<string, unknown>;

    for (const pool of [plain, withWeth]) {
      // The WETH path must emit NO starting tick — the SDK applies its own
      // default (-230400). Emitting one silently reprices every live launch.
      expect(pool.tickIfToken0IsClanker).toBeUndefined();
      expect(pool.pairedToken).toBe("WETH");
      expect(pool.positions).toEqual(POOL_POSITIONS.Project);
      // Exactly these two keys, so a new field cannot appear unnoticed.
      expect(Object.keys(pool).sort()).toEqual(["pairedToken", "positions"]);
    }
    expect(JSON.stringify(withWeth)).toBe(JSON.stringify(plain));
  });

  it("REFUSES a non-WETH launch when the numeraire price is missing", () => {
    // Fail closed. Defaulting here is exactly what produced the $0.000013 coin.
    expect(() => buildClankerConfig({ ...base, numeraire: NVDA_ROBINHOOD })).toThrow(
      /price|ethPerNumeraireUnit/i,
    );
  });

  it("prices a NVDA launch at the same market cap as WETH", () => {
    const cfg = buildClankerConfig({
      ...base, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: NVDA_ETH_PER_UNIT,
    });
    expect(cfg.pool?.tickIfToken0IsClanker).toBe(-19600);
    expect(cfg.pool?.tickIfToken0IsClanker).not.toBe(CLANKER_DEFAULT_START_TICK);
  });

  it("shifts the position curve so one position touches the starting tick", () => {
    // clankerTokenV4 refuses otherwise: "One position must be touching the starting tick."
    const cfg = buildClankerConfig({
      ...base, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: NVDA_ETH_PER_UNIT,
    });
    const positions = cfg.pool!.positions as Array<{ tickLower: number; tickUpper: number }>;
    expect(positions.some((p) => p.tickLower === cfg.pool!.tickIfToken0IsClanker)).toBe(true);
  });

  it("preserves the curve's shape — same widths, same weights", () => {
    const weth = buildClankerConfig({ ...base }).pool!.positions as Array<any>;
    const mini = buildClankerConfig({
      ...base, numeraire: NVDA_ROBINHOOD, ethPerNumeraireUnit: NVDA_ETH_PER_UNIT,
    }).pool!.positions as Array<any>;
    expect(mini.length).toBe(weth.length);
    mini.forEach((p, i) => {
      expect(p.tickUpper - p.tickLower).toBe(weth[i].tickUpper - weth[i].tickLower);
      expect(p.positionBps).toBe(weth[i].positionBps);
    });
  });
});
