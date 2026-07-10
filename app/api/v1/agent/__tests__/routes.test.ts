import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as agentDoc } from "@/app/api/v1/agent/route";
import { POST as createApp } from "@/app/api/v1/agent/apps/route";
import { GET as getStatus } from "@/app/api/v1/agent/apps/[id]/route";
import { GET as getRequiredKeys } from "@/app/api/v1/agent/apps/[id]/required-keys/route";
import { POST as deployApp } from "@/app/api/v1/agent/apps/[id]/deploy/route";
import { GET as listApps } from "@/app/api/v1/apps/projects/route";
import { GET as checkCredits } from "@/app/api/v1/apps/credits/route";

/**
 * Functional tests for the agent/apps proxy route handlers. Each handler must
 * forward to the right minidev-backend path (with the id URL-encoded for the
 * dynamic routes) and relay the upstream response. We mock global fetch and
 * assert the outgoing URL + method.
 */

const BACKEND = "https://backend.test";
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("MINIDEV_INTERNAL_API_URL", BACKEND);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const url = (p: string) => `https://tokens.fun${p}`;
function lastCall() {
  const [u, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return { u: u as string, init: init as RequestInit };
}

describe("agent + apps proxy routes", () => {
  it("GET /api/v1/agent → backend GET /api/v1/agent", async () => {
    const res = await agentDoc(new NextRequest(url("/api/v1/agent"), { method: "GET" }));
    expect(res.status).toBe(200);
    const { u, init } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/agent`);
    expect(init.method).toBe("GET");
  });

  it("POST /api/v1/agent/apps → backend POST /api/v1/agent/apps with body", async () => {
    const req = new NextRequest(url("/api/v1/agent/apps"), {
      method: "POST",
      headers: { authorization: "Bearer mk_x", "content-type": "application/json" },
      body: JSON.stringify({ prompt: "make a coin gallery app" }),
    });
    await createApp(req);
    const { u, init } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/agent/apps`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ prompt: "make a coin gallery app" });
  });

  it("GET /api/v1/agent/apps/:id → encodes the id in the backend path", async () => {
    const req = new NextRequest(url("/api/v1/agent/apps/a%2Fb%20c"), { method: "GET" });
    await getStatus(req, { params: Promise.resolve({ id: "a/b c" }) });
    const { u } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/agent/apps/a%2Fb%20c`);
  });

  it("GET /api/v1/agent/apps/:id/required-keys → correct backend path", async () => {
    const req = new NextRequest(url("/api/v1/agent/apps/proj1/required-keys"), { method: "GET" });
    await getRequiredKeys(req, { params: Promise.resolve({ id: "proj1" }) });
    const { u } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/agent/apps/proj1/required-keys`);
  });

  it("POST /api/v1/agent/apps/:id/deploy → backend deploy path with keys body", async () => {
    const req = new NextRequest(url("/api/v1/agent/apps/proj1/deploy"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ keys: { NEXT_PUBLIC_X: "v" } }),
    });
    await deployApp(req, { params: Promise.resolve({ id: "proj1" }) });
    const { u, init } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/agent/apps/proj1/deploy`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ keys: { NEXT_PUBLIC_X: "v" } });
  });

  it("GET /api/v1/apps/projects → forwards limit/offset query", async () => {
    const req = new NextRequest(url("/api/v1/apps/projects?limit=20&offset=40"), { method: "GET" });
    await listApps(req);
    const { u } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/apps/projects?limit=20&offset=40`);
  });

  it("GET /api/v1/apps/credits → backend credits path", async () => {
    const req = new NextRequest(url("/api/v1/apps/credits"), { method: "GET" });
    await checkCredits(req);
    const { u } = lastCall();
    expect(u).toBe(`${BACKEND}/api/v1/apps/credits`);
  });
});
