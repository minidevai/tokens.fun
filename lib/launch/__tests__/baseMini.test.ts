import { describe, it, expect } from "vitest";
import {
  getNumeraire,
  assertAllowedNumeraire,
  listLiveNumeraires,
  listNumeraires,
  defaultNumeraire,
  MINI_BASE,
  MINI_WETH_POOL_ID,
} from "../numeraires";
import { numeraireOptions } from "../numeraireCopy";
import { bridgePoolKeyFor, poolIdFromKey } from "@/app/lib/uniswap/routePlan";

describe("MINI on Base (experimental numeraire)", () => {
  it("is registered with the verified MINI/WETH pool constants", () => {
    const n = getNumeraire(8453, MINI_BASE);
    expect(n).not.toBeNull();
    expect(n!.symbol).toBe("MINI");
    expect(n!.decimals).toBe(18);
    expect(n!.status).toBe("experimental");
    expect(n!.display).toBe("twap-usd");
    expect(n!.peg).toBeUndefined();
    // WETH-quoted bridge (unlike the USDC-quoted stocks) through MINI's own
    // dynamic-fee, hooked Clanker pool — the exact pool the buyback swaps through.
    expect(n!.priceSource).toMatchObject({
      kind: "v4-twap",
      quote: "weth",
      poolId: MINI_WETH_POOL_ID,
      bridge: { fee: 0x800000, tickSpacing: 200, hooks: "0xd60D6B218116cFd801E28F78d011a203D2b068Cc" },
    });
  });

  it("has a bridge pool key that hashes to the declared pool id (fail-closed guard)", () => {
    // bridgePoolKeyFor throws if the params don't hash to MINI_WETH_POOL_ID.
    const key = bridgePoolKeyFor(8453, MINI_BASE);
    expect(key).not.toBeNull();
    expect(poolIdFromKey(key!).toLowerCase()).toBe(MINI_WETH_POOL_ID.toLowerCase());
  });

  it("is admitted by the server gate but hidden from the live picker", () => {
    expect(assertAllowedNumeraire(8453, MINI_BASE).symbol).toBe("MINI");
    // experimental → not in the live list / picker …
    expect(listLiveNumeraires(8453).map((n) => n.symbol)).not.toContain("MINI");
    expect(numeraireOptions(8453).map((o) => o.symbol)).not.toContain("MINI");
    // … but revealed in preview mode, and always in the full admissible list.
    expect(
      numeraireOptions(8453, undefined, { includeExperimental: true }).map((o) => o.symbol),
    ).toContain("MINI");
    expect(listNumeraires(8453).map((n) => n.symbol)).toContain("MINI");
  });

  it("does not change the default Base numeraire (still WETH)", () => {
    expect(defaultNumeraire(8453).symbol).toBe("WETH");
  });
});
