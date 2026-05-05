import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

/**
 * Source-level checks for the new /api/minidev/apps/[appId]/* proxies.
 * These routes forward to minidev-backend on the user's behalf, so each must:
 *   1. Run requireAppCreator before forwarding (auth + ownership + buildExperienceEnabled)
 *   2. Use proxyToMinidev for the upstream call (centralizes x-internal-api-key)
 *   3. Never trust client-supplied wallet — always use the resolved auth.walletAddress
 *
 * Following the existing pattern in __tests__/security/endpoint-auth.test.ts:
 * source-level checks, since runtime DB connections aren't available in tests.
 */

const proxyDir = resolve(__dirname, "../../app/api/minidev/apps/[appId]");

function readRoute(routePath: string): string | null {
  const fullPath = resolve(proxyDir, routePath);
  if (!existsSync(fullPath)) return null;
  return readFileSync(fullPath, "utf-8");
}

const ALL_PROXY_ROUTES = [
  "chat/route.ts",
  "messages/route.ts",
  "generate/route.ts",
  "jobs/[jobId]/route.ts",
  "jobs/[jobId]/poll/route.ts",
  "files/route.ts",
  "export/route.ts",
];

describe("Phase 2 proxies exist", () => {
  for (const path of ALL_PROXY_ROUTES) {
    it(`${path} exists`, () => {
      const route = readRoute(path);
      expect(route, `${path} should exist`).not.toBeNull();
    });
  }
});

describe("Phase 2 proxies — every route gates with requireAppCreator", () => {
  for (const path of ALL_PROXY_ROUTES) {
    it(`${path} calls requireAppCreator and bails on Response`, () => {
      const route = readRoute(path);
      expect(route).not.toBeNull();
      expect(route).toContain("requireAppCreator");
      // Must short-circuit on Response (= NextResponse error)
      expect(route).toContain("instanceof Response");
    });
  }
});

describe("Phase 2 proxies — never trust client-supplied wallet", () => {
  for (const path of ALL_PROXY_ROUTES) {
    it(`${path} forwards auth.walletAddress (server-resolved), not body wallet`, () => {
      const route = readRoute(path);
      expect(route).not.toBeNull();
      // The forwarded request's wallet must come from the resolved auth context.
      // Allow either query param (GET-ish) or body field (POST/PATCH).
      expect(route).toMatch(/auth\.walletAddress/);
      // And should NEVER contain client-trust patterns like body.creatorWallet etc.
      // (We accept a body object that contains creatorWallet only if the value
      //  is auth.walletAddress — the regex below ensures it.)
      expect(route).not.toMatch(/creatorWallet:\s*body\./);
    });
  }
});

describe("Phase 2 proxies — use centralized minidevForward", () => {
  for (const path of ALL_PROXY_ROUTES) {
    it(`${path} forwards via proxyToMinidev`, () => {
      const route = readRoute(path);
      expect(route).not.toBeNull();
      expect(route).toContain("proxyToMinidev");
      // Should target an /api/internal/ path on the upstream
      expect(route).toMatch(/\/api\/internal\//);
    });
  }
});

describe("Long-poll + export routes set Vercel maxDuration", () => {
  it("jobs/[jobId]/poll/route.ts sets maxDuration > 30s", () => {
    const route = readRoute("jobs/[jobId]/poll/route.ts");
    expect(route).not.toBeNull();
    expect(route).toMatch(/export\s+const\s+maxDuration\s*=\s*\d+/);
    const match = route!.match(/export\s+const\s+maxDuration\s*=\s*(\d+)/);
    const value = match ? parseInt(match[1], 10) : 0;
    expect(value).toBeGreaterThan(30);
  });

  it("export/route.ts sets maxDuration so big-zip downloads don't time out", () => {
    const route = readRoute("export/route.ts");
    expect(route).not.toBeNull();
    expect(route).toMatch(/export\s+const\s+maxDuration\s*=\s*\d+/);
  });
});

describe("Attachment URLs are filtered server-side", () => {
  it("chat route filters attachments to https?://", () => {
    const route = readRoute("chat/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("safeAttachments");
    expect(route).toMatch(/\^https\?:\\\/\\\//);
  });

  it("generate route filters attachments to https?://", () => {
    const route = readRoute("generate/route.ts");
    expect(route).not.toBeNull();
    expect(route).toContain("safeAttachments");
    expect(route).toMatch(/\^https\?:\\\/\\\//);
  });
});
