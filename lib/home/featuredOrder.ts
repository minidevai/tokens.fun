/**
 * Display order for the homepage Featured carousel.
 *
 * The query had no ORDER BY, so Postgres returned rows in heap order and the
 * cards appeared in an arbitrary sequence that could change between deploys —
 * Builder ($0 volume) sat between two active coins.
 *
 * Order is 24h volume descending: the liveliest coin leads, dormant ones fall to
 * the end. Sorting happens here rather than in SQL because `cached_volume_24h` is
 * a TEXT column — casting it in Postgres throws on any non-numeric value, and the
 * featured set is small and already fetched, so there is nothing to gain from
 * pushing it down.
 *
 * Note this is volume-driven, not a pinned position: a coin that starts trading
 * moves up on its own. If a slot ever needs to be fixed regardless of activity,
 * that wants an explicit rank column, not a special case here.
 */

/** The token fields the ordering reads. */
export interface FeaturedSortable {
  tokenAddress: string;
  name?: string | null;
  /** `deployed_tokens.cached_volume_24h` — TEXT, so parse before comparing. */
  cachedVolume24h?: string | null;
}

/**
 * Volume as a number, or null when it is missing or not a usable figure.
 *
 * Null rather than 0 so the caller can decide where unknowns go. Coercing junk
 * to a number risks `Number("")` being 0 (fine) or a partial parse promoting a
 * dormant coin up the carousel (not fine).
 */
function volumeOf(token: FeaturedSortable): number | null {
  const raw = token.cachedVolume24h;
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Featured rows in display order, highest 24h volume first.
 *
 * Unknown/zero volume sorts last, and ties break by name so the sequence is
 * stable across renders instead of flickering with whatever order the DB
 * happened to return. Returns a new array; the input is not mutated.
 */
export function sortFeatured<T extends { token: FeaturedSortable }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const av = volumeOf(a.token);
    const bv = volumeOf(b.token);
    if (av !== bv) {
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av !== bv) return bv - av;
    }
    return (a.token.name ?? a.token.tokenAddress).localeCompare(
      b.token.name ?? b.token.tokenAddress,
    );
  });
}
