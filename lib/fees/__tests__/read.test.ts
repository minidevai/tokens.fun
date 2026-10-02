import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { parseUsdTotal } from "../read";

describe("parseUsdTotal", () => {
  it("parses numeric strings from Postgres", () => {
    expect(parseUsdTotal({ usd: "197.4", unpriced: "3" })).toEqual({ usd: 197.4, unpriced: 3 });
  });
  it("returns zeros for an empty result, never NaN", () => {
    expect(parseUsdTotal(undefined)).toEqual({ usd: 0, unpriced: 0 });
    expect(parseUsdTotal({ usd: null, unpriced: null })).toEqual({ usd: 0, unpriced: 0 });
  });
});
