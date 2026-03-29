import { describe, it, expect, vi, beforeAll } from "vitest";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

/**
 * Security Tests: Verify that dangerous unauthenticated endpoints have been
 * removed or secured. Each test documents a specific vulnerability and confirms
 * the fix is in place via static source analysis.
 *
 * We use source-level checks because the DB module throws without DATABASE_URL
 * at import time, making functional tests impractical without a full test DB.
 */

const appDir = resolve(__dirname, "../../app/api");

function readRoute(routePath: string): string | null {
  const fullPath = resolve(appDir, routePath);
  if (!existsSync(fullPath)) return null;
  return readFileSync(fullPath, "utf-8");
}

describe("Security: Dangerous endpoint removal", () => {
  it("run-migration endpoint should not exist (was publicly accessible DB migration)", () => {
    const route = readRoute("run-migration/route.ts");
    expect(route).toBeNull();
  });
});

describe("Security: Endpoints require Privy auth", () => {
  it("save-idea should call verifyPrivyToken before processing", () => {
    const route = readRoute("save-idea/route.ts");
    expect(route).not.toBeNull();
    // Must import and call verifyPrivyToken
    expect(route).toContain("verifyPrivyToken");
    // Auth check must happen: 401 returned when not authenticated
    expect(route).toContain("401");
  });

  it("referral/create should call verifyPrivyToken before processing", () => {
    const route = readRoute("referral/create/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyPrivyToken");
    expect(route).toContain("401");
  });

  it("referral/mine should call verifyPrivyToken before returning data", () => {
    const route = readRoute("referral/mine/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyPrivyToken");
    expect(route).toContain("401");
  });

  it("referral/earnings should call verifyPrivyToken before returning data", () => {
    const route = readRoute("referral/earnings/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyPrivyToken");
    expect(route).toContain("401");
  });

  it("upload-image should call verifyPrivyToken before uploading", () => {
    const route = readRoute("upload-image/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyPrivyToken");
    expect(route).toContain("401");
  });

  it("save-idea should NOT trust client-supplied userId or creatorWallet without verification", () => {
    const route = readRoute("save-idea/route.ts");
    expect(route).not.toBeNull();
    // Should use verifiedUser identity, not raw body fields for user identity
    expect(route).toContain("verifiedUser");
  });

  it("referral/create should NOT trust client-supplied userId", () => {
    const route = readRoute("referral/create/route.ts");
    expect(route).not.toBeNull();
    // Should use the verified user's ID from Privy, not from request body
    expect(route).toContain("verifiedUser");
  });
});

describe("Security: Cron endpoints fail closed", () => {
  const cronFiles = [
    "cron/refresh-dune/route.ts",
    "cron/refresh-market-data/route.ts",
    "dune/route.ts",
    "dune-revenue/route.ts",
  ];

  for (const file of cronFiles) {
    it(`${file} should use fail-closed auth pattern`, () => {
      const route = readRoute(file);
      if (route === null) return; // file may not exist

      // VULNERABLE pattern: if (cronSecret && auth !== ...)
      // SECURE pattern: if (!cronSecret || auth !== ...)
      expect(route).not.toMatch(/if\s*\(\s*cronSecret\s*&&/);
      expect(route).toMatch(/if\s*\(\s*!cronSecret\s*\|\|/);
    });
  }
});

describe("Security: NEXT_PUBLIC_ key leak prevention", () => {
  it("save-idea route should NOT reference NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY", () => {
    const route = readRoute("save-idea/route.ts");
    expect(route).not.toBeNull();
    expect(route).not.toContain("NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY");
  });

  it("build-status route should NOT reference NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY", () => {
    const route = readRoute("build-status/route.ts");
    if (route !== null) {
      expect(route).not.toContain("NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY");
    }
  });
});
