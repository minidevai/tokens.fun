import { describe, it, expect } from "vitest";
import {
  getNumeraire,
  assertAllowedNumeraire,
  listLiveNumeraires,
  listNumeraires,
  defaultNumeraire,
  NVDAC_BASE,
  NVDAC_USDC_POOL_ID,
} from "../numeraires";
import { numeraireOptions } from "../numeraireCopy";

describe("NVDAc on Base (experimental)", () => {
  it("is registered with the Phase-0-verified constants", () => {
    const n = getNumeraire(8453, NVDAC_BASE);
    expect(n).not.toBeNull();
    expect(n!.symbol).toBe("NVDAc");
    expect(n!.decimals).toBe(8);
    expect(n!.status).toBe("experimental");
    expect(n!.display).toBe("twap-usd");
    expect(n!.peg).toBeUndefined(); // an equity floats — no peg
    expect(n!.priceSource).toMatchObject({
      kind: "v4-twap",
      quote: "usdc",
      poolId: NVDAC_USDC_POOL_ID,
      bridge: { fee: 9900, tickSpacing: 99, hooks: "0x0000000000000000000000000000000000000000" },
    });
  });

  it("is admitted by the server gate but hidden from the picker", () => {
    expect(assertAllowedNumeraire(8453, NVDAC_BASE).symbol).toBe("NVDAc");
    expect(listLiveNumeraires(8453).map((n) => n.symbol)).toEqual(["WETH"]);
    expect(numeraireOptions(8453).map((o) => o.symbol)).toEqual(["WETH"]);
    expect(listNumeraires(8453).map((n) => n.symbol).sort()).toEqual(["NVDAc", "WETH"]);
  });

  it("appears in the picker only in preview mode (includeExperimental)", () => {
    expect(numeraireOptions(8453, undefined, { includeExperimental: true }).map((o) => o.symbol).sort()).toEqual([
      "NVDAc",
      "WETH",
    ]);
    // Default (no preview) still hides it.
    expect(numeraireOptions(8453).map((o) => o.symbol)).toEqual(["WETH"]);
  });

  it("does not change the default Base numeraire (still WETH)", () => {
    expect(defaultNumeraire(8453).symbol).toBe("WETH");
  });
});
