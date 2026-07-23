import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Capture the argument passed to `.where(...)` so we can assert the chain filter.
const h = vi.hoisted(() => {
  const mockLimit = vi.fn().mockResolvedValue([]);
  const mockOrderBy = vi.fn(() => ({ limit: mockLimit }));
  const mockWhere = vi.fn((_where?: unknown) => ({ orderBy: mockOrderBy }));
  return { mockWhere, mockOrderBy, mockLimit };
});

vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: h.mockWhere }) }) },
}));
vi.mock("@/lib/db-retry", () => ({
  withDbRetry: (fn: () => unknown) => fn(),
}));

import { GET } from "../route";

function req(qs: string) {
  return new NextRequest(`http://localhost:3000/api/tokens${qs}`);
}

describe("GET /api/tokens chain filter", () => {
  beforeEach(() => h.mockWhere.mockClear());

  it("applies a where filter when a supported chainId is passed", async () => {
    await GET(req("?chainId=4663"));
    expect(h.mockWhere).toHaveBeenCalledTimes(1);
    expect(h.mockWhere.mock.calls[0][0]).toBeDefined(); // an eq(chainId, 4663) condition
  });

  it("applies no filter for an unsupported chainId and no query", async () => {
    await GET(req("?chainId=999"));
    expect(h.mockWhere.mock.calls[0][0]).toBeUndefined();
  });

  it("applies no filter when neither q nor chainId is passed", async () => {
    await GET(req(""));
    expect(h.mockWhere.mock.calls[0][0]).toBeUndefined();
  });

  it("returns the shaped payload", async () => {
    const res = await GET(req("?chainId=4663"));
    const json = await res.json();
    expect(json).toHaveProperty("data");
    expect(Array.isArray(json.data)).toBe(true);
  });
});
