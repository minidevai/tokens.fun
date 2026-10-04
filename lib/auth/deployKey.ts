import { timingSafeCompare } from "./timingSafeCompare";

/**
 * Which server key a request carries: the shared deploy key ("main"), EarnKit's own key
 * ("earnkit"), or neither. EarnKit's launches all come from one server IP, so its key skips the
 * per-IP limits in /api/v1/deploy; the per-creator-wallet daily cap still applies to it.
 * Keys are read on each call; an unset key never matches.
 */
export function deployCaller(authHeader: string | null): "main" | "earnkit" | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const bearer = authHeader.slice(7);
  if (!bearer) return null;
  const main = process.env.DEPLOY_API_KEY ?? "";
  const earnkit = process.env.EARNKIT_DEPLOY_API_KEY ?? "";
  if (main && timingSafeCompare(bearer, main)) return "main";
  if (earnkit && timingSafeCompare(bearer, earnkit)) return "earnkit";
  return null;
}
