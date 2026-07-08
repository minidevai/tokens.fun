import { describe, it, expect } from "vitest";
import { CLANKER_ARBITRUM } from "../clankerFees";

// These addresses were verified on Arbitrum mainnet (deploy + collect txs).
// A typo here means fees route to the wrong contract — lock them.
describe("CLANKER_ARBITRUM addresses", () => {
  it("matches the on-chain-verified Clanker v4 Arbitrum deployment", () => {
    expect(CLANKER_ARBITRUM.factory.toLowerCase()).toBe(
      "0xeb9d2a726edffc887a574dc7f46b3a3638e8e44f",
    );
    expect(CLANKER_ARBITRUM.lpLocker.toLowerCase()).toBe(
      "0xf3622742b1e446d92e45e22923ef11c2fcd55d68",
    );
    expect(CLANKER_ARBITRUM.feeLocker.toLowerCase()).toBe(
      "0x92c0dcbaba17b0f5f3a7537da82c0f80520e4df6",
    );
    expect(CLANKER_ARBITRUM.weth.toLowerCase()).toBe(
      "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
    );
  });
});
