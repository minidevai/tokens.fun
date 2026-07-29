/**
 * Relevance ranking for token search. The DB filters candidates with a substring
 * (`ILIKE %q%`) match on name/symbol; this ranks them so the BEST match surfaces
 * first (exact symbol → exact name → prefix → word-prefix → substring →
 * subsequence), instead of the raw newest-first DB order. The subsequence tier
 * gives light fuzziness (gaps allowed, e.g. "osms" → "osmosis") for when the
 * candidate set is loosened beyond strict substring.
 */

export interface RankableToken {
  name: string | null | undefined;
  symbol: string | null | undefined;
}

/** True if every char of `q` appears in `text` in order (gaps allowed). */
function isSubsequence(q: string, text: string): boolean {
  if (!q) return false;
  let i = 0;
  for (let j = 0; j < text.length && i < q.length; j++) {
    if (text[j] === q[i]) i++;
  }
  return i === q.length;
}

/** Whether any whitespace-separated word in `text` starts with `q`. */
function anyWordStartsWith(text: string, q: string): boolean {
  return text.split(/\s+/).some((w) => w.startsWith(q));
}

/**
 * Score a token against a query. Higher = better; 0 = no match. Case-insensitive.
 * The tiers are spaced so a symbol match always outranks the equivalent name match.
 */
export function scoreTokenMatch(
  query: string,
  name: string | null | undefined,
  symbol: string | null | undefined,
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const n = (name ?? "").toLowerCase();
  const s = (symbol ?? "").toLowerCase();

  if (s === q) return 1000;
  if (n === q) return 900;
  if (s.startsWith(q)) return 800;
  if (n.startsWith(q)) return 700;
  if (n && anyWordStartsWith(n, q)) return 600;
  if (s.includes(q)) return 500;
  if (n.includes(q)) return 400;
  if (s && isSubsequence(q, s)) return 300;
  if (n && isSubsequence(q, n)) return 200;
  return 0;
}

/**
 * Sort tokens by relevance to `query`, most relevant first. Stable within a tier:
 * ties keep the input order (the DB already sorts newest-first), so among equally
 * relevant matches the newest wins. Zero-score rows are kept (the DB already
 * filtered to real matches) but sink to the bottom.
 */
export function rankTokenMatches<T extends RankableToken>(query: string, rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index, score: scoreTokenMatch(query, row.name, row.symbol) }))
    .sort((a, b) => (b.score - a.score) || (a.index - b.index))
    .map((x) => x.row);
}
