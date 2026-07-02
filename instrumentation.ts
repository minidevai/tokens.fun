import * as Sentry from "@sentry/nextjs";

// ⚠️ TEMPORARY LOCAL CHANGE — REVERT BEFORE COMMITTING ⚠️
// The Sentry server-config import + node-cron + OpenTelemetry chain adds
// significant compile time in dev. Skipping all of it locally; production
// keeps the original behavior. Restore by removing the IS_DEV_SKIP guard.
const IS_DEV_SKIP = process.env.NODE_ENV !== "production";

export async function register() {
  if (IS_DEV_SKIP) {
    console.log("[instrumentation] dev: skipping Sentry init");
    return;
  }

  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Initialize Sentry for server-side error tracking
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Sentry error handler for caught errors in Server Components
export const onRequestError = Sentry.captureRequestError;
