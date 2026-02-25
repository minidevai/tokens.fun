import { describe, it, expect, vi, beforeEach } from "vitest";
import { ethers } from "ethers";

// Mock the config module
vi.mock("../config/buybackConfig", () => ({
  BUYBACK_CONFIG: {
    cronSchedule: "0 14 * * *",
    minValueUsd: 100,
    slippageBps: 500,
    buybackWallet: "0x1234567890123456789012345678901234567890",
    buybackPrivateKey: "0x" + "1".repeat(64),
    miniToken: "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07",
    burnAddress: "0x000000000000000000000000000000000000dEaD",
    weth: "0x4200000000000000000000000000000000000006",
    cronSecret: "test-secret",
    chainId: 8453,
    rpcUrl: "https://base.publicnode.com",
  },
  validateBuybackConfig: () => ({ valid: true, errors: [] }),
}));

describe("Buyback Configuration", () => {
  it("should have correct default values", async () => {
    const { BUYBACK_CONFIG } = await import("../config/buybackConfig");

    expect(BUYBACK_CONFIG.minValueUsd).toBe(100);
    expect(BUYBACK_CONFIG.slippageBps).toBe(500);
    expect(BUYBACK_CONFIG.cronSchedule).toBe("0 14 * * *");
    expect(BUYBACK_CONFIG.miniToken).toBe(
      "0x534b7aAD1Cdb6F02eC48CAbe428f0D9131E40B07"
    );
    expect(BUYBACK_CONFIG.burnAddress).toBe(
      "0x000000000000000000000000000000000000dEaD"
    );
    expect(BUYBACK_CONFIG.weth).toBe(
      "0x4200000000000000000000000000000000000006"
    );
  });
});

describe("isThresholdMet", () => {
  it("should return true when WETH value exceeds threshold", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const wethBalance = ethers.utils.parseEther("0.05"); // 0.05 ETH
    const ethPriceUsd = 3000; // $3000 per ETH

    const result = await isThresholdMet(wethBalance, ethPriceUsd);

    expect(result.met).toBe(true);
    expect(result.valueUsd).toBe(150); // 0.05 * 3000 = $150
  });

  it("should return false when WETH value is below threshold", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const wethBalance = ethers.utils.parseEther("0.01"); // 0.01 ETH
    const ethPriceUsd = 3000; // $3000 per ETH

    const result = await isThresholdMet(wethBalance, ethPriceUsd);

    expect(result.met).toBe(false);
    expect(result.valueUsd).toBe(30); // 0.01 * 3000 = $30
  });

  it("should return false when WETH balance is exactly at threshold", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const wethBalance = ethers.utils.parseEther("0.0333333"); // ~$100 at $3000/ETH
    const ethPriceUsd = 3000;

    const result = await isThresholdMet(wethBalance, ethPriceUsd);

    // 0.0333333 * 3000 = 99.9999, just under $100
    expect(result.met).toBe(false);
  });

  it("should return true when balance is just above threshold", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const wethBalance = ethers.utils.parseEther("0.034"); // $102 at $3000/ETH
    const ethPriceUsd = 3000;

    const result = await isThresholdMet(wethBalance, ethPriceUsd);

    expect(result.met).toBe(true);
    expect(result.valueUsd).toBeCloseTo(102, 0);
  });

  it("should handle zero balance", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const wethBalance = ethers.BigNumber.from(0);
    const ethPriceUsd = 3000;

    const result = await isThresholdMet(wethBalance, ethPriceUsd);

    expect(result.met).toBe(false);
    expect(result.valueUsd).toBe(0);
  });
});

describe("getEthPriceUsd", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should fetch ETH price from Coingecko", async () => {
    const mockPrice = 2850.42;

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ ethereum: { usd: mockPrice } }),
    });

    const { getEthPriceUsd } = await import("./buybackService");
    const price = await getEthPriceUsd();

    expect(price).toBe(mockPrice);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
      expect.any(Object)
    );
  });

  it("should throw on API error", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
    });

    const { getEthPriceUsd } = await import("./buybackService");

    await expect(getEthPriceUsd()).rejects.toThrow("Coingecko API error: 429");
  });
});

describe("validateBuybackConfig", () => {
  it("should return valid when all required config is present", async () => {
    const { validateBuybackConfig } = await import("../config/buybackConfig");
    const result = validateBuybackConfig();

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

describe("Buyback USD Calculations", () => {
  it("should correctly calculate USD value for various ETH amounts", async () => {
    const { isThresholdMet } = await import("./buybackService");

    const testCases = [
      { eth: "0.001", price: 3000, expectedUsd: 3, shouldMeet: false },
      { eth: "0.01", price: 3000, expectedUsd: 30, shouldMeet: false },
      { eth: "0.05", price: 3000, expectedUsd: 150, shouldMeet: true },
      { eth: "0.1", price: 3000, expectedUsd: 300, shouldMeet: true },
      { eth: "1", price: 3000, expectedUsd: 3000, shouldMeet: true },
      { eth: "0.05", price: 2000, expectedUsd: 100, shouldMeet: true },
      { eth: "0.04", price: 2500, expectedUsd: 100, shouldMeet: true },
      { eth: "0.025", price: 4000, expectedUsd: 100, shouldMeet: true },
    ];

    for (const tc of testCases) {
      const balance = ethers.utils.parseEther(tc.eth);
      const result = await isThresholdMet(balance, tc.price);

      expect(result.valueUsd).toBeCloseTo(tc.expectedUsd, 2);
      expect(result.met).toBe(tc.shouldMeet);
    }
  });
});

describe("Fee Split Configuration", () => {
  it("should have correct fee percentages (40/50/10)", () => {
    const creatorBps = 4000; // 40%
    const adminBps = 5000; // 50%
    const buybackBps = 1000; // 10%

    const totalBps = creatorBps + adminBps + buybackBps;

    expect(totalBps).toBe(10000); // 100%
    expect(creatorBps / 100).toBe(40);
    expect(adminBps / 100).toBe(50);
    expect(buybackBps / 100).toBe(10);
  });
});
