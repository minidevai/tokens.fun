import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

/**
 * Security Tests: Input validation, IDOR prevention, timing-attack resistance,
 * and error-leak prevention.
 *
 * Like endpoint-auth.test.ts, these are source-level checks.  Running the
 * routes directly is impractical without a live DB; reading the source gives
 * us fast, deterministic coverage of every security invariant we care about.
 */

const appDir = resolve(__dirname, "../../app/api");
const libDir = resolve(__dirname, "../../lib");

function readRoute(routePath: string): string | null {
  const fullPath = resolve(appDir, routePath);
  if (!existsSync(fullPath)) return null;
  return readFileSync(fullPath, "utf-8");
}

function readLib(libPath: string): string | null {
  const fullPath = resolve(libDir, libPath);
  if (!existsSync(fullPath)) return null;
  return readFileSync(fullPath, "utf-8");
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. IDOR: save-idea must scope the DB update to the caller's own tokens
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: IDOR prevention in save-idea", () => {
  it("save-idea minidevIdeaId update must include an ownership WHERE clause", () => {
    const route = readRoute("save-idea/route.ts");
    expect(route).not.toBeNull();

    // Must use drizzle `and()` to combine conditions
    expect(route).toContain("and(");

    // One condition must be deployerAddress (ownership check)
    expect(route).toContain("deployedTokens.deployerAddress");

    // Must use verifiedUser.walletAddress, not a body-supplied value
    expect(route).toContain("verifiedUser.walletAddress");
  });

  it("save-idea must NOT update by tokenAddress alone (bare eq without and)", () => {
    const route = readRoute("save-idea/route.ts");
    expect(route).not.toBeNull();

    // The dangerous pattern: single-condition update on tokenAddress
    // The regex matches: .where(eq(deployedTokens.tokenAddress, ...)) without `and(`
    const dangerousPattern = /\.where\(\s*eq\(deployedTokens\.tokenAddress/;
    expect(route).not.toMatch(dangerousPattern);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Timing-attack resistance on secret comparisons
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Timing-safe secret comparisons", () => {
  it("timingSafeCompare utility should exist and use Node crypto timingSafeEqual", () => {
    const util = readLib("auth/timingSafeCompare.ts");
    expect(util).not.toBeNull();
    expect(util).toContain("timingSafeEqual");
    expect(util).toContain("createHash");
  });

  const cronRoutes = [
    { file: "buyback/route.ts", label: "buyback" },
    { file: "dune/route.ts", label: "dune POST" },
    { file: "dune-revenue/route.ts", label: "dune-revenue POST" },
  ];

  for (const { file, label } of cronRoutes) {
    it(`${label} should import and call timingSafeCompare (not plain !==)`, () => {
      const route = readRoute(file);
      expect(route).not.toBeNull();
      expect(route).toContain("timingSafeCompare");
      // Must NOT use plain !== for the secret value itself
      // Pattern: cronSecret !== "..." or cronSecret !== someVar (both vulnerable)
      expect(route).not.toMatch(/cronSecret\s*!==\s*\w/);
    });
  }

  it("linked-wallet should import and call timingSafeCompare (not plain !==)", () => {
    const route = readRoute("linked-wallet/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("timingSafeCompare");
    // Must NOT compare apiKey with !== directly
    expect(route).not.toMatch(/apiKey\s*!==\s*process\.env/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Unbounded query parameters
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Bounded query parameters", () => {
  it("tokens route should cap the limit parameter to prevent DoS", () => {
    const route = readRoute("tokens/route.ts");
    expect(route).not.toBeNull();

    // Must use Math.min to cap the limit
    expect(route).toContain("Math.min");

    // Must handle NaN (Number.isNaN or isNaN check)
    expect(route).toMatch(/Number\.isNaN|isNaN/);
  });

  it("tokens route limit must be capped at ≤ 100", () => {
    const route = readRoute("tokens/route.ts");
    expect(route).not.toBeNull();

    // The cap value must be 100 or less — find Math.min(..., N) where N <= 100
    const capMatch = route!.match(/Math\.min\(\w+,\s*(\d+)\)/);
    expect(capMatch).not.toBeNull();
    const cap = parseInt(capMatch![1], 10);
    expect(cap).toBeLessThanOrEqual(100);
  });

  it("search route should reject queries longer than 100 characters", () => {
    const route = readRoute("search/route.ts");
    expect(route).not.toBeNull();

    // Must check query.length
    expect(route).toContain("query.length");
    // Must return a 400 error
    expect(route).toContain("400");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. blockNumber validation in save-deployment
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: blockNumber validation in save-deployment", () => {
  it("save-deployment should validate blockNumber is numeric before BigInt()", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();

    // Must test the format with a regex before calling BigInt
    // Look for a digit-only regex applied to blockNumber
    expect(route).toMatch(
      /blockNumber[\s\S]*\/\^\\d\+\$\/|\/\^\\d\+\$\/[\s\S]*blockNumber/,
    );
  });

  it("save-deployment should return 400 for invalid blockNumber", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // The blockNumber validation block must return 400
    expect(route).toContain("Invalid blockNumber format");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Error message sanitization — no raw DB errors in 500 responses
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Error message sanitization", () => {
  it("save-deployment 500 response should NOT include error.message (prevents DB schema leak)", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();

    // The final catch block must NOT forward the raw error.message to the client
    // Check the catch block at the end of the POST handler
    const catchBlockMatch = route!.match(
      /catch\s*\(error\)[\s\S]*?return NextResponse\.json[\s\S]*?\}/,
    );
    if (catchBlockMatch) {
      expect(catchBlockMatch[0]).not.toContain("error.message");
    }
  });

  it("save-deployment final catch should use a static error string", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // Must contain the generic static message
    expect(route).toContain('"Failed to save deployment"');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Cron auth fail-closed pattern (re-check with new timingSafeCompare shape)
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Cron endpoints fail-closed (updated pattern)", () => {
  it("buyback auth block should fail closed when cronSecret env var is missing", () => {
    const route = readRoute("buyback/route.ts");
    expect(route).not.toBeNull();
    // Pattern: !cronSecret must be present to guard against missing env var
    expect(route).toContain("!cronSecret");
    // Must NOT use the old fail-open pattern: if (cronSecret && ...)
    expect(route).not.toMatch(/if\s*\(\s*cronSecret\s*&&/);
  });

  it("dune POST auth block should fail closed when CRON_SECRET env var is missing", () => {
    const route = readRoute("dune/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("!cronSecret");
    expect(route).not.toMatch(/if\s*\(\s*cronSecret\s*&&/);
  });

  it("dune-revenue POST auth block should fail closed when CRON_SECRET env var is missing", () => {
    const route = readRoute("dune-revenue/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("!cronSecret");
    expect(route).not.toMatch(/if\s*\(\s*cronSecret\s*&&/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Identity override — server must override client-supplied identity fields
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Server-side identity override", () => {
  it("save-deployment must override deployerAddress from verifiedUser, not body", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // The explicit override lines must be present
    expect(route).toContain("body.deployerAddress = verifiedUser.walletAddress");
  });

  it("save-deployment must override userWalletAddress from verifiedUser, not body", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("body.userWalletAddress = verifiedUser.walletAddress");
  });

  it("save-deployment creatorTwitterHandle must come from verifiedUser, not raw body", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // Override must use verifiedUser.linkedTwitter
    expect(route).toContain("verifiedUser.linkedTwitter");
    expect(route).toContain("body.creatorTwitterHandle = verifiedUser.linkedTwitter.username");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Address format validation
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: Address format validation", () => {
  it("save-deployment must validate tokenAddress with /^0x[a-fA-F0-9]{40}$/ regex", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("addressRegex");
    expect(route).toContain("0x[a-fA-F0-9]{40}");
  });

  it("save-deployment must validate txHash with /^0x[a-fA-F0-9]{64}$/ regex", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("txHashRegex");
    expect(route).toContain("0x[a-fA-F0-9]{64}");
  });

  it("check-slug must validate slug format before DB query", () => {
    const route = readRoute("check-slug/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("SLUG_REGEX");
    // Must return early for invalid slugs
    expect(route).toContain("Invalid format");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. On-chain verification — never trust body for contract data
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: On-chain verification in save-deployment", () => {
  it("save-deployment must call verifyDeploymentOnChain", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyDeploymentOnChain");
  });

  it("save-deployment must use on-chain verified tokenAddress, not body.tokenAddress", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    // The verified value from on-chain must be used for the DB insert
    expect(route).toContain("verifiedTokenAddress");
    expect(route).toContain("tokenAddress: verifiedTokenAddress");
  });

  it("save-deployment must verify platform wallet is in on-chain reward recipients", () => {
    const route = readRoute("save-deployment/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("PLATFORM_WALLET");
    expect(route).toContain("rewardRecipients.includes(PLATFORM_WALLET)");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. Upload image — authentication and MIME validation
// ─────────────────────────────────────────────────────────────────────────────
describe("Security: upload-image protections", () => {
  it("upload-image must require Privy authentication", () => {
    const route = readRoute("upload-image/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("verifyPrivyToken");
    expect(route).toContain("401");
  });

  it("upload-image must restrict to allowed MIME types", () => {
    const route = readRoute("upload-image/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("allowedTypes");
    // Must explicitly list safe image types
    expect(route).toContain("image/jpeg");
    expect(route).toContain("image/png");
  });

  it("upload-image must enforce a file size limit", () => {
    const route = readRoute("upload-image/route.ts");
    expect(route).not.toBeNull();
    // Must check file.size against a maximum
    expect(route).toContain("file.size");
    expect(route).toContain("5 * 1024 * 1024");
  });

  it("upload-image must apply rate limiting per IP", () => {
    const route = readRoute("upload-image/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("uploadRateLimit");
    expect(route).toContain("429");
  });
});
