import { describe, it, expect, afterEach } from "vitest";
import { CLANKER_FEE_CHAINS, earnkitSafeWallet, getClankerFeeChain, MINI_KNOWN_OWNERS, platformWallet, platformWallets, resolveChunkSize } from "../config";
import { STORE_TOKENS, CLAIMED_REWARDS } from "../abi";
import { toEventSelector } from "viem";

describe("fee config", () => {
  const saved = process.env.ADMIN_WALLET_ADDRESS;
  const savedExtra = process.env.PLATFORM_WALLETS_EXTRA;
  afterEach(() => {
    process.env.ADMIN_WALLET_ADDRESS = saved;
    if (savedExtra === undefined) delete process.env.PLATFORM_WALLETS_EXTRA;
    else process.env.PLATFORM_WALLETS_EXTRA = savedExtra;
  });

  it("covers base, robinhood, arbitrum with lowercase addresses", () => {
    expect(CLANKER_FEE_CHAINS.map((c) => c.chainId).sort((a, b) => a - b)).toEqual([4663, 8453, 42161]);
    for (const c of CLANKER_FEE_CHAINS) {
      for (const a of [c.feeLocker, ...c.lockers]) expect(a).toMatch(/^0x[0-9a-f]{40}$/);
      expect(c.chunkSize <= BigInt(10000)).toBe(true);
    }
    expect(getClankerFeeChain(8453).lockers).toContain("0x63d2dfea64b3433f4071a98665bcd7ca14d93496");
  });

  it("knows all three historical MINI owners", () => {
    expect(MINI_KNOWN_OWNERS).toEqual([
      "0x749565c3e1e96d7944680e684e005ca20e0bdab3",
      "0x99bea6c1a39810855a4e5222fd8d874fd10c4b61",
      "0x7c0460aaf5d6dda08acd3e9161ee2bac75a87090",
    ]);
  });

  it("requires a valid platform wallet", () => {
    process.env.ADMIN_WALLET_ADDRESS = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
    expect(platformWallet()).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
    process.env.ADMIN_WALLET_ADDRESS = "nope";
    expect(() => platformWallet()).toThrow(/ADMIN_WALLET_ADDRESS/);
  });

  it("platformWallets = primary + validated, lowercased PLATFORM_WALLETS_EXTRA", () => {
    process.env.ADMIN_WALLET_ADDRESS = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
    delete process.env.PLATFORM_WALLETS_EXTRA;
    expect(platformWallets()).toEqual(["0xc8a889577446153e28d42254b75238ae31ec7d57"]);
    process.env.PLATFORM_WALLETS_EXTRA = " 0x" + "AB".repeat(20) + ", 0xc8a889577446153e28d42254b75238ae31ec7d57 ,";
    expect(platformWallets()).toEqual(["0xc8a889577446153e28d42254b75238ae31ec7d57", "0x" + "ab".repeat(20)]);
    process.env.PLATFORM_WALLETS_EXTRA = "0x" + "ab".repeat(20) + ",0xnope";
    expect(() => platformWallets()).toThrow(/PLATFORM_WALLETS_EXTRA/);
  });

  it("earnkitSafeWallet is null when unset, lowercased when valid, and throws when set-but-invalid", () => {
    const saved = process.env.EARNKIT_SAFE;
    try {
      delete process.env.EARNKIT_SAFE;
      expect(earnkitSafeWallet()).toBeNull();
      process.env.EARNKIT_SAFE = "0xc8A889577446153e28D42254B75238Ae31EC7D57";
      expect(earnkitSafeWallet()).toBe("0xc8a889577446153e28d42254b75238ae31ec7d57");
      process.env.EARNKIT_SAFE = "nope";
      expect(() => earnkitSafeWallet()).toThrow(/EARNKIT_SAFE/);
    } finally {
      if (saved === undefined) delete process.env.EARNKIT_SAFE; else process.env.EARNKIT_SAFE = saved;
    }
  });

  it("chunk size is overridable per chain via FEE_INDEX_CHUNK_SIZE_<chainId>", () => {
    expect(resolveChunkSize(8453, BigInt(10000), {})).toBe(BigInt(10000));
    expect(resolveChunkSize(8453, BigInt(10000), { FEE_INDEX_CHUNK_SIZE_8453: "2000" })).toBe(BigInt(2000));
    expect(resolveChunkSize(8453, BigInt(10000), { FEE_INDEX_CHUNK_SIZE_4663: "2000" })).toBe(BigInt(10000));
    expect(resolveChunkSize(8453, BigInt(10000), { FEE_INDEX_CHUNK_SIZE_8453: "" })).toBe(BigInt(10000)); // empty = unset
    for (const bad of ["0", "-5", "1.5", "abc", "1e3", " "]) {
      expect(() => resolveChunkSize(8453, BigInt(10000), { FEE_INDEX_CHUNK_SIZE_8453: bad })).toThrow(/FEE_INDEX_CHUNK_SIZE_8453/);
    }
  });

  it("uses the onchain-verified topic0s", () => {
    expect(toEventSelector(STORE_TOKENS)).toBe("0xadf5da7301d0edbace5767201c524369b56f4040e2eafc873897493fc466e35d");
    expect(toEventSelector(CLAIMED_REWARDS)).toBe("0x21d15f71483b597e8f0009e83b90b2117f6f98c185d7173857dddcae5eb8546a");
  });
});
