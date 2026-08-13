import { describe, it, expect } from "vitest";
import { sortFeatured } from "../featuredOrder";

/**
 * The homepage Featured query had no ORDER BY, so Postgres returned rows in heap
 * order and the cards shuffled arbitrarily — Builder ($0 volume) landed between
 * two active coins.
 *
 * Ordering is by 24h volume, descending, so the liveliest coin leads and dormant
 * ones fall to the end. `cached_volume_24h` is a TEXT column, so it must be
 * compared numerically: lexically "9" sorts after "15", which would put a $9
 * coin ahead of a $15k one.
 */
const t = (name: string, cachedVolume24h: string | null | undefined) => ({
  token: { name, cachedVolume24h, tokenAddress: `0x${name}` },
});
const names = (rows: ReturnType<typeof t>[]) => rows.map((r) => r.token.name);

describe("sortFeatured", () => {
  it("orders by 24h volume, highest first", () => {
    const out = sortFeatured([t("grotto", "15404.71"), t("bot", "90912.11"), t("mini", "15156.1")]);
    expect(names(out)).toEqual(["bot", "grotto", "mini"]);
  });

  it("compares NUMERICALLY, not as text", () => {
    // Lexically "9" > "15"; numerically 15 > 9. Text ordering gets this backwards.
    expect(names(sortFeatured([t("nine", "9"), t("fifteen", "15")]))).toEqual(["fifteen", "nine"]);
  });

  it("puts a zero-volume coin last — this is what pins Builder to the end", () => {
    const out = sortFeatured([t("builder", "0"), t("bot", "90912.11"), t("grotto", "15404.71")]);
    expect(names(out)).toEqual(["bot", "grotto", "builder"]);
    expect(names(out).at(-1)).toBe("builder");
  });

  it.each([null, undefined, "", "  ", "n/a", "NaN"])(
    "treats unusable volume (%s) as last, never as a huge number",
    (bad) => {
      const out = sortFeatured([t("bad", bad as string), t("good", "1")]);
      expect(names(out)).toEqual(["good", "bad"]);
    },
  );

  it("breaks ties deterministically by name so the order cannot flicker between renders", () => {
    const a = sortFeatured([t("zeta", "0"), t("alpha", "0"), t("mid", "0")]);
    const b = sortFeatured([t("mid", "0"), t("zeta", "0"), t("alpha", "0")]);
    expect(names(a)).toEqual(names(b));
    expect(names(a)).toEqual(["alpha", "mid", "zeta"]);
  });

  it("does not mutate the caller's array", () => {
    const input = [t("a", "1"), t("b", "2")];
    const before = names(input);
    sortFeatured(input);
    expect(names(input)).toEqual(before);
  });

  it("handles an empty list", () => {
    expect(sortFeatured([])).toEqual([]);
  });
});
