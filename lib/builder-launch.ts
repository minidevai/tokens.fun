/**
 * Builder genesis launch instant — single source of truth, importable from BOTH
 * server and client code (no "use client" here; components/home/builderLaunch.ts
 * re-exports it for the existing client countdown hooks).
 *
 * Stored with the explicit offset so it resolves to the same moment everywhere.
 */
export const BUILDER_LAUNCH_ISO = "2026-07-15T19:45:00+05:30";
export const BUILDER_LAUNCH_MS = new Date(BUILDER_LAUNCH_ISO).getTime();

/** True once the launch instant has passed (server- or client-side). */
export function isBuilderLaunched(now: number = Date.now()): boolean {
  return now >= BUILDER_LAUNCH_MS;
}

/** Cookie name for the pre-launch preview unlock (set httpOnly by the API route). */
export const BUILDER_PREVIEW_COOKIE = "builder_preview";

/**
 * The value the unlock cookie must carry. Not a session token — this is a
 * marketing embargo for a fixed window, not account security. The password
 * itself never goes into the cookie.
 */
export const BUILDER_PREVIEW_COOKIE_VALUE = "unlocked-v1";

/** Server-side password check. Env-overridable; operator default per 2026-07-15 request. */
export function isCorrectPreviewPassword(candidate: string): boolean {
  const expected = (process.env.BUILDER_PREVIEW_PASSWORD || "2005").trim();
  return candidate.trim() === expected;
}
