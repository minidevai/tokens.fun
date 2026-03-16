import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("Buyback API Endpoint", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe("Authentication", () => {
    it("should reject requests without authentication", async () => {
      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: vi.fn(),
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {},
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(401);
      expect(json.error).toBe("Unauthorized");
    });

    it("should reject requests with invalid CRON_SECRET", async () => {
      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: vi.fn(),
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer wrong-secret",
        },
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(401);
      expect(json.error).toBe("Unauthorized");
    });

    it("should accept requests with valid CRON_SECRET", async () => {
      const mockCheckAndExecute = vi.fn().mockResolvedValue({
        success: true,
        skipped: true,
        reason: "No WETH balance",
        wethBalance: "0",
        wethValueUsd: 0,
      });

      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
          minValueUsd: 100,
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: mockCheckAndExecute,
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer test-secret-12345",
        },
      });

      const response = await GET(request as any);

      expect(response.status).toBe(200);
      expect(mockCheckAndExecute).toHaveBeenCalled();
    });
  });

  describe("Buyback Execution", () => {
    it("should return skipped when threshold not met", async () => {
      const mockCheckAndExecute = vi.fn().mockResolvedValue({
        success: true,
        skipped: true,
        reason: "Threshold not met: $50 < $100",
        wethBalance: "0.02",
        wethValueUsd: 50,
      });

      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
          minValueUsd: 100,
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: mockCheckAndExecute,
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer test-secret-12345",
        },
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.skipped).toBe(true);
      expect(json.reason).toContain("Threshold not met");
    });

    it("should return success when buyback executes", async () => {
      const mockCheckAndExecute = vi.fn().mockResolvedValue({
        success: true,
        wethBalance: "0.05",
        wethValueUsd: 150,
        miniReceived: "1000000",
        miniBurned: "1000000",
        swapTxHash: "0xabc123",
        burnTxHash: "0xdef456",
      });

      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
          minValueUsd: 100,
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: mockCheckAndExecute,
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer test-secret-12345",
        },
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.skipped).toBeUndefined();
      expect(json.miniReceived).toBe("1000000");
      expect(json.miniBurned).toBe("1000000");
      expect(json.transactions.swap).toContain("basescan.org");
      expect(json.transactions.burn).toContain("basescan.org");
    });

    it("should return error when buyback fails", async () => {
      const mockCheckAndExecute = vi.fn().mockResolvedValue({
        success: false,
        error: "Swap failed: Insufficient liquidity",
        wethBalance: "0.05",
        wethValueUsd: 150,
      });

      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
          minValueUsd: 100,
        },
        validateBuybackConfig: () => ({ valid: true, errors: [] }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: mockCheckAndExecute,
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer test-secret-12345",
        },
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(500);
      expect(json.success).toBe(false);
      expect(json.error).toContain("Swap failed");
    });
  });

  describe("Configuration Validation", () => {
    it("should return 503 when config is invalid", async () => {
      vi.doMock("@/lib/config/buybackConfig", () => ({
        BUYBACK_CONFIG: {
          cronSecret: "test-secret-12345",
        },
        validateBuybackConfig: () => ({
          valid: false,
          errors: ["BUYBACK_WALLET_ADDRESS is not configured"],
        }),
      }));

      vi.doMock("@/lib/services/buybackService", () => ({
        checkAndExecuteBuyback: vi.fn(),
      }));

      const { GET } = await import("./route");

      const request = new Request("http://localhost:3000/api/buyback", {
        method: "GET",
        headers: {
          authorization: "Bearer test-secret-12345",
        },
      });

      const response = await GET(request as any);
      const json = await response.json();

      expect(response.status).toBe(503);
      expect(json.error).toBe("Configuration error");
      expect(json.details).toContain("BUYBACK_WALLET_ADDRESS is not configured");
    });
  });
});

describe("POST endpoint", () => {
  it("should work the same as GET", async () => {
    vi.resetModules();

    const mockCheckAndExecute = vi.fn().mockResolvedValue({
      success: true,
      skipped: true,
      reason: "No balance",
      wethBalance: "0",
      wethValueUsd: 0,
    });

    vi.doMock("@/lib/config/buybackConfig", () => ({
      BUYBACK_CONFIG: {
        cronSecret: "test-secret-12345",
        minValueUsd: 100,
      },
      validateBuybackConfig: () => ({ valid: true, errors: [] }),
    }));

    vi.doMock("@/lib/services/buybackService", () => ({
      checkAndExecuteBuyback: mockCheckAndExecute,
    }));

    const { POST } = await import("./route");

    const request = new Request("http://localhost:3000/api/buyback", {
      method: "POST",
      headers: {
        authorization: "Bearer test-secret-12345",
      },
    });

    const response = await POST(request as any);
    expect(response.status).toBe(200);
  });
});
