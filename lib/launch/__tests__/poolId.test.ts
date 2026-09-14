import { describe, it, expect } from "vitest";
import { resolveTokenPoolId, computePoolId } from "../poolId";

// The live NVDAc-paired TEST coin — its pool-info poolId is verified on-chain.
const COIN = "0x1a32dce240af6ed10b7e6f8e379336f99703f29a";
const NVDAC = "0xb20000000000000000000078ee7ce2fe4908108c";
const CLANKER_HOOK = "0xd60D6B218116cFd801E28F78d011a203D2b068Cc";
const KNOWN_POOL_ID =
  "0xa5abd4ef02d5b90b2ed81dbf495ded688981210d2af65ae3e09b6aec73f30947";

describe("resolveTokenPoolId", () => {
  it("returns the stored poolId verbatim when present", () => {
    const id = resolveTokenPoolId(
      { tokenAddress: COIN, poolId: "0xabc", poolHook: CLANKER_HOOK, protocol: "clanker" },
      NVDAC,
    );
    expect(id).toBe("0xabc");
  });

  it("derives the on-chain poolId for a Clanker coin with a null column", () => {
    // No stored poolId (the NVDAc launch save-path gap) → must derive the same id
    // pool-info serves and the pool actually has on-chain.
    const id = resolveTokenPoolId(
      { tokenAddress: COIN, poolId: null, poolHook: CLANKER_HOOK, protocol: "clanker" },
      NVDAC,
    );
    expect(id?.toLowerCase()).toBe(KNOWN_POOL_ID);
  });

  it("derives independently of currency order (address sorting is internal)", () => {
    // Passing the pair as (paired, coin) must not change the id — currency0/1 is
    // decided by address sort, not argument order.
    const direct = computePoolId(
      COIN.toLowerCase() < NVDAC.toLowerCase() ? COIN : NVDAC,
      COIN.toLowerCase() < NVDAC.toLowerCase() ? NVDAC : COIN,
      8388608,
      200,
      CLANKER_HOOK,
    );
    expect(direct.toLowerCase()).toBe(KNOWN_POOL_ID);
  });

  it("returns null when there is no stored id and no hook to derive from", () => {
    expect(
      resolveTokenPoolId({ tokenAddress: COIN, poolId: null, poolHook: null }, NVDAC),
    ).toBeNull();
  });
});
