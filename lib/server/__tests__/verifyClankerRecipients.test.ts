import { describe, it, expect } from "vitest";
import {
  computeStartingMarketCap,
  computeV4PoolId,
  type V4PoolKey,
} from "../verifyClankerRecipients";
import { getChain } from "@/lib/chains/registry";

const TOKEN = "0x1111111111111111111111111111111111111111";
const WETH_BASE = "0x4200000000000000000000000000000000000006";

function poolKey(hooks: string): V4PoolKey {
  return { currency0: TOKEN, currency1: WETH_BASE, fee: 8388608, tickSpacing: 200, hooks };
}

describe("computeV4PoolId", () => {
  it("is deterministic for the same key", () => {
    const h = getChain(8453).poolHook;
    expect(computeV4PoolId(poolKey(h))).toBe(computeV4PoolId(poolKey(h)));
  });

  it("produces a DIFFERENT poolId for the Base vs Robinhood hook", () => {
    // This is the bug the design doc warns about: if we used Base's hook for a
    // Robinhood pool, the derived poolId (and the chart) would be wrong.
    const baseId = computeV4PoolId(poolKey(getChain(8453).poolHook));
    const rhId = computeV4PoolId(poolKey(getChain(4663).poolHook));
    expect(baseId).not.toBe(rhId);
  });

  it("returns a 32-byte hex id", () => {
    const id = computeV4PoolId(poolKey(getChain(4663).poolHook));
    expect(id).toMatch(/^0x[0-9a-f]{64}$/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Starting market cap — numeraire awareness
// ─────────────────────────────────────────────────────────────────────────────

const NVDA_ROBINHOOD = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const SUPPLY_1B = BigInt("1000000000") * BigInt("1000000000000000000"); // 1e9 tokens, 18 dec

/** sqrtPriceX96 encoding a raw currency1-per-currency0 price. */
function sqrtPriceX96For(rawPrice: number): bigint {
  return BigInt(Math.round(Math.sqrt(rawPrice) * 2 ** 96));
}

/** The exact formula that shipped before numeraire support, for regression. */
function legacyMcapEth(sqrtPriceX96: bigint, token: string, supply: bigint) {
  const sqrtP = Number(sqrtPriceX96) / 2 ** 96;
  const rawPrice = sqrtP * sqrtP;
  const tokenIsCurrency0 = token.toLowerCase() < WETH_BASE.toLowerCase();
  const wethPerToken = tokenIsCurrency0 ? rawPrice : 1 / rawPrice;
  return wethPerToken * (Number(supply) / 1e18);
}

describe("computeStartingMarketCap", () => {
  const BELOW_WETH = "0x1000000000000000000000000000000000000000";
  const ABOVE_WETH = "0xf000000000000000000000000000000000000000";
  // Sorts AFTER WETH (0x42..) but BEFORE MINI (0x53..) — the two numeraires
  // disagree about which currency slot this token occupies.
  const BETWEEN = "0x5000000000000000000000000000000000000000";

  it("WETH pool, token is currency0 — identical to the pre-numeraire formula", () => {
    const sqrtPriceX96 = sqrtPriceX96For(1e-9); // 1e-9 WETH per token
    const result = computeStartingMarketCap({
      sqrtPriceX96,
      tokenAddress: BELOW_WETH,
      totalSupplyRaw: SUPPLY_1B,
      numeraireAddress: WETH_BASE,
      numeraireDecimals: 18,
      numeraireEthPerUnit: 1,
    });
    expect(result).not.toBeNull();
    expect(result!.mcapEth).toBeCloseTo(legacyMcapEth(sqrtPriceX96, BELOW_WETH, SUPPLY_1B), 9);
    expect(result!.mcapNumeraire).toBeCloseTo(result!.mcapEth, 12);
  });

  it("WETH pool, token is currency1 — identical to the pre-numeraire formula", () => {
    const sqrtPriceX96 = sqrtPriceX96For(1e9); // token is currency1
    const result = computeStartingMarketCap({
      sqrtPriceX96,
      tokenAddress: ABOVE_WETH,
      totalSupplyRaw: SUPPLY_1B,
      numeraireAddress: WETH_BASE,
      numeraireDecimals: 18,
      numeraireEthPerUnit: 1,
    });
    expect(result).not.toBeNull();
    expect(result!.mcapEth).toBeCloseTo(legacyMcapEth(sqrtPriceX96, ABOVE_WETH, SUPPLY_1B), 9);
  });

  it("orders against the ACTUAL numeraire — a WETH assumption inverts the price", () => {
    const sqrtPriceX96 = sqrtPriceX96For(1e-9);
    const againstMini = computeStartingMarketCap({
      sqrtPriceX96,
      tokenAddress: BETWEEN,
      totalSupplyRaw: SUPPLY_1B,
      numeraireAddress: NVDA_ROBINHOOD,
      numeraireDecimals: 18,
      numeraireEthPerUnit: 1,
    })!;
    // Against MINI the token IS currency0 (0x50.. < 0x53..), so the price is
    // used as-is. The old WETH-assumed ordering would have inverted it.
    expect(againstMini.mcapNumeraire).toBeCloseTo(1e-9 * 1e9, 9);
    expect(againstMini.mcapNumeraire).not.toBeCloseTo(
      legacyMcapEth(sqrtPriceX96, BETWEEN, SUPPLY_1B),
      3,
    );
  });

  it("converts a MINI-denominated market cap into ETH (not reported as ETH 1:1)", () => {
    const sqrtPriceX96 = sqrtPriceX96For(1e-9);
    const ethPerMini = 6.9e-10;
    const result = computeStartingMarketCap({
      sqrtPriceX96,
      tokenAddress: BETWEEN,
      totalSupplyRaw: SUPPLY_1B,
      numeraireAddress: NVDA_ROBINHOOD,
      numeraireDecimals: 18,
      numeraireEthPerUnit: ethPerMini,
    })!;
    expect(result.mcapNumeraire).toBeCloseTo(1, 9); // 1 whole MINI of market cap
    expect(result.mcapEth).toBeCloseTo(ethPerMini, 15);
    // The bug: storing the MINI figure in a column everything reads as ETH.
    expect(result.mcapNumeraire / result.mcapEth).toBeGreaterThan(1e8);
  });

  it("uses the numeraire's real decimals (6-decimal numeraire)", () => {
    const SIX_DEC = "0xa000000000000000000000000000000000000000"; // sorts after the token
    const token = "0x1000000000000000000000000000000000000000";
    // 1e-9 whole numeraire units per whole token => raw price 1e-9 * 10^(6-18).
    const sqrtPriceX96 = sqrtPriceX96For(1e-9 * 10 ** (6 - 18));
    const result = computeStartingMarketCap({
      sqrtPriceX96,
      tokenAddress: token,
      totalSupplyRaw: SUPPLY_1B,
      numeraireAddress: SIX_DEC,
      numeraireDecimals: 6,
      numeraireEthPerUnit: 0.0005, // e.g. a $1 stable at $2000/ETH
    })!;
    expect(result.mcapNumeraire).toBeCloseTo(1, 6);
    // The 18-decimal assumption would have been 1e12 times smaller.
    expect(result.mcapNumeraire).not.toBeCloseTo(1e-12, 12);
  });

  const nullCases: [string, Parameters<typeof computeStartingMarketCap>[0]][] = [
    [
      "uninitialised pool (sqrtPriceX96 = 0)",
      {
        sqrtPriceX96: BigInt(0),
        tokenAddress: BELOW_WETH,
        totalSupplyRaw: SUPPLY_1B,
        numeraireAddress: WETH_BASE,
        numeraireDecimals: 18,
        numeraireEthPerUnit: 1,
      },
    ],
    [
      "zero supply",
      {
        sqrtPriceX96: sqrtPriceX96For(1e-9),
        tokenAddress: BELOW_WETH,
        totalSupplyRaw: BigInt(0),
        numeraireAddress: WETH_BASE,
        numeraireDecimals: 18,
        numeraireEthPerUnit: 1,
      },
    ],
    [
      "unknown numeraire price (fails closed, never assumes 1 ETH)",
      {
        sqrtPriceX96: sqrtPriceX96For(1e-9),
        tokenAddress: BELOW_WETH,
        totalSupplyRaw: SUPPLY_1B,
        numeraireAddress: NVDA_ROBINHOOD,
        numeraireDecimals: 18,
        numeraireEthPerUnit: null,
      },
    ],
  ];

  it.each(nullCases)("returns null for %s", (_name, params) => {
    expect(computeStartingMarketCap(params)).toBeNull();
  });
});
