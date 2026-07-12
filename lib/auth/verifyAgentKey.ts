// Resolve an agent's `mk_` API key to the identity it represents.
//
// The key itself is minted and stored in minidev-backend (see TOK-38), scoped
// to a wallet + tokenAddress at creation (app/api/agents/route.ts calls the
// scope endpoint). We never trust the caller: we hand the raw key to
// minidev-backend's internal resolver and use ONLY what it returns. Fail-closed
// (null) on missing config, non-2xx, or malformed response.

const MINIDEV_INTERNAL_API_URL = process.env.MINIDEV_INTERNAL_API_URL;
const MINIDEV_INTERNAL_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY;

export interface VerifiedAgentKey {
  /** Owner wallet the key resolves to (lowercased). */
  walletAddress: string;
  /** The coin the key is scoped to (lowercased), if minidev returns one. */
  tokenAddress: string | null;
  agentId: string | null;
}

/** Pull a `mk_…` bearer token out of an Authorization header, or null. */
export function extractAgentKey(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.startsWith("mk_") ? token : null;
}

export async function verifyAgentKey(
  authHeader: string | null,
): Promise<VerifiedAgentKey | null> {
  const key = extractAgentKey(authHeader);
  if (!key) return null;
  if (!MINIDEV_INTERNAL_API_URL || !MINIDEV_INTERNAL_API_KEY) return null;
  try {
    const res = await fetch(
      `${MINIDEV_INTERNAL_API_URL.replace(/\/$/, "")}/api/internal/keys/verify`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-api-key": MINIDEV_INTERNAL_API_KEY,
        },
        body: JSON.stringify({ apiKey: key }),
        cache: "no-store",
      },
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const wallet =
      typeof data?.walletAddress === "string"
        ? data.walletAddress.toLowerCase()
        : null;
    if (!wallet) return null;
    return {
      walletAddress: wallet,
      tokenAddress:
        typeof data?.tokenAddress === "string"
          ? data.tokenAddress.toLowerCase()
          : null,
      agentId: typeof data?.agentId === "string" ? data.agentId : null,
    };
  } catch {
    return null;
  }
}
