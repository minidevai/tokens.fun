/**
 * Retries a DB call that fails due to transient network errors (Neon HTTP fetch
 * ETIMEDOUT / fetch failed). The Neon serverless driver speaks HTTP under the
 * hood, so a Railway → Neon connectivity blip surfaces as a NeonDbError with
 * "fetch failed" / ETIMEDOUT — those are safe to retry. Real query errors
 * (syntax, constraint, etc.) are not retried.
 */
export async function withDbRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientDbError(err) || i === attempts - 1) throw err;
      const backoffMs = 150 * (i + 1) + Math.floor(Math.random() * 100);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastErr;
}

function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string; message?: string; cause?: unknown; sourceError?: unknown };
  if (e.code === "ETIMEDOUT" || e.code === "ECONNRESET" || e.code === "ECONNREFUSED") return true;
  const msg = (e.message || "").toLowerCase();
  if (msg.includes("fetch failed") || msg.includes("error connecting to database")) return true;
  if (e.cause) return isTransientDbError(e.cause);
  if (e.sourceError) return isTransientDbError(e.sourceError);
  return false;
}
