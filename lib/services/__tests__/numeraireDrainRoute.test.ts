import { describe, it, expect } from "vitest";
import { numeraireDrainRoute } from "@/lib/launch/numeraireDrainRoute";
import {
  getNumeraire,
  defaultNumeraire,
  NVDAC_BASE,
  usdcAddressFor,
  type Numeraire,
} from "@/lib/launch/numeraires";
import { NATIVE_CURRENCY } from "@/app/lib/uniswap/routePlan";

const BASE = 8453;
const nvdac = getNumeraire(BASE, NVDAC_BASE) as Numeraire;
const usdc = usdcAddressFor(BASE)!.toLowerCase();

describe("numeraireDrainRoute — the sweep's NVDAc -> ETH path", () => {
  it("builds NVDAc -> USDC -> native ETH, chaining correctly", () => {
    const route = numeraireDrainRoute(BASE, nvdac);
    expect(route).not.toBeNull();
    expect(route!).toHaveLength(2);

    // Hop 1: NVDAc in, USDC out (the bridge pool).
    expect(route![0].currencyIn.toLowerCase()).toBe(NVDAC_BASE.toLowerCase());
    expect(route![0].currencyOut.toLowerCase()).toBe(usdc);

    // Hop 2: USDC in, native ETH out (the on-ramp) — the input of hop 2 must be
    // exactly the output of hop 1, and the final output must be native ETH so the
    // encoded swap lands as ETH we can wrap.
    expect(route![1].currencyIn.toLowerCase()).toBe(usdc);
    expect(route![1].currencyOut.toLowerCase()).toBe(NATIVE_CURRENCY.toLowerCase());
  });

  it("returns null for WETH — the chain's own numeraire never needs draining", () => {
    expect(numeraireDrainRoute(BASE, defaultNumeraire(BASE))).toBeNull();
  });
});
