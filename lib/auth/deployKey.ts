import { timingSafeCompare } from "./timingSafeCompare";

/**
 * "earnkit" when the request carries EarnKit's deploy key, else null. EarnKit is the only caller since v3
 * (2026-10-28): the shared DEPLOY_API_KEY (X-bot, minidev) was retired. An unset key never matches.
 */
export function deployCaller(authHeader: string | null): "earnkit" | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const bearer = authHeader.slice(7);
  const earnkit = process.env.EARNKIT_DEPLOY_API_KEY ?? "";
  return bearer && earnkit && timingSafeCompare(bearer, earnkit) ? "earnkit" : null;
}
