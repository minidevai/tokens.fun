/**
 * Link-out to Clanker's own token admin.
 *
 * The tokens.fun admin page stays the primary surface; this is the escape
 * hatch so an owner can still claim fees and manage reward positions if our
 * UI misbehaves.
 *
 * Coverage (measured 2026-08-27 across all 58 deployed tokens): 49 are indexed
 * by clanker.world as `clanker_v4`, including every Robinhood (4663) and
 * Arbitrum token — chain is not a discriminator. The tokens without a Clanker
 * page are the agent tokens launched on the Doppler hook, so `protocol` is the
 * right gate.
 */

/** Canonical clanker.world page for a token. */
export function clankerTokenUrl(tokenAddress: string): string {
  return `https://www.clanker.world/clanker/${tokenAddress}`;
}

/**
 * The clanker.world ADMIN page for a token — the token page's `/admin` sub-route,
 * where reward recipients / vault / advanced config are managed. This is where the
 * coin page's "Admin" button and the /coin/[id]/admin redirect point (one click
 * deeper than the plain token page).
 */
export function clankerAdminUrl(tokenAddress: string): string {
  return `${clankerTokenUrl(tokenAddress)}/admin`;
}

/**
 * Whether this token has a clanker.world page worth linking to. Doppler tokens
 * do not — linking them out would be a dead link.
 */
export function hasClankerAdmin(protocol: string | null | undefined): boolean {
  return protocol === "clanker";
}
