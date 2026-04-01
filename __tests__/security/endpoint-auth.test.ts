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

describe("Security: Dangerous endpoint removal (expanded)", () => {
  it("no route.ts should import or call eval()", () => {
    const dangerousRoutes = [
      "save-deployment/route.ts",
      "save-idea/route.ts",
      "link-twitter/route.ts",
      "upload-image/route.ts",
    ];
    for (const file of dangerousRoutes) {
      const route = readRoute(file);
      if (route !== null) {
        expect(route, `${file} must not contain eval()`).not.toContain("eval(");
      }
    }
  });
});

describe("Security: Internal/admin endpoints require auth", () => {
  it("linked-wallet should require DEPLOY_API_KEY authentication", () => {
    const route = readRoute("linked-wallet/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("DEPLOY_API_KEY");
    expect(route).toContain("401");
  });

  it("linked-wallet must use fail-closed auth: missing key → 401", () => {
    const route = readRoute("linked-wallet/route.ts");
    expect(route).not.toBeNull();
    // deployApiKey must be checked — prevents bypass when env var is not set
    expect(route).toContain("!deployApiKey");
  });

  it("dune GET should NOT require authentication (public cache read)", () => {
    const route = readRoute("dune/route.ts");
    expect(route).not.toBeNull();
    // The GET handler reads cached data — no auth needed
    // The POST handler IS protected — verify GET does not contain 401 auth logic
    const getBlock = route!.split("export async function POST")[0];
    expect(getBlock).not.toContain("Unauthorized");
  });

  it("dune POST (refresh) must require CRON_SECRET", () => {
    const route = readRoute("dune/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("CRON_SECRET");
    // POST block must contain 401
    const postBlock = route!.split("export async function POST")[1] || "";
    expect(postBlock).toContain("401");
  });
});

describe("Security: Social account impersonation prevention", () => {
  it("link-twitter must read Twitter handle from Privy JWT, not request body", () => {
    const route = readRoute("link-twitter/route.ts");
    expect(route).not.toBeNull();
    // Must use verifiedUser.linkedTwitter, NOT body or query params
    expect(route).toContain("verifiedUser.linkedTwitter");
    // Must NOT read twitterHandle from the request body/params
    expect(route).not.toContain("request.json()");
    expect(route).not.toContain("searchParams.get");
  });

  it("link-twitter must require wallet to be present in JWT (not wallet-less session)", () => {
    const route = readRoute("link-twitter/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifiedUser.walletAddress");
    // Must 401 if no wallet
    expect(route).toContain("401");
  });

  it("save-deployment must reject tokens missing platform wallet in reward recipients", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("PLATFORM_WALLET");
    // Returns 403 when platform wallet is absent
    expect(route).toContain("403");
  });
});

describe("Security: Referral code verification", () => {
  it("save-deployment must verify referral codes server-side against the DB", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // Must look up referral code in DB, not just trust body value
    expect(route).toContain("referralCodes");
    expect(route).toContain("verifiedReferralCode");
    expect(route).toContain("verifiedReferrerWallet");
  });

  it("save-deployment must use verified referral data for DB insert", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // The insert must use verified values, not raw body values
    expect(route).toContain("referralCode: verifiedReferralCode");
    expect(route).toContain("referrerWallet: verifiedReferrerWallet");
  });
});
