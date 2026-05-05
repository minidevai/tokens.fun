import * as Sentry from "@sentry/nextjs";

// ⚠️ TEMPORARY LOCAL CHANGE — REVERT BEFORE COMMITTING ⚠️
// The Sentry server-config import + node-cron + OpenTelemetry chain adds
// significant compile time in dev. Skipping all of it locally; production
// keeps the original behavior. Restore by removing the IS_DEV_SKIP guard.
const IS_DEV_SKIP = process.env.NODE_ENV !== "production";

export async function register() {
  if (IS_DEV_SKIP) {
    console.log("[instrumentation] dev: skipping Sentry init + dune cron");
    return;
  }

  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Initialize Sentry for server-side error tracking
    await import("./sentry.server.config");

    const cron = await import("node-cron");
    const { refreshPerTokenQueries, refreshMasterQuery } = await import("./lib/dune-refresh");

    cron.schedule("0 0,12 * * *", async () => {
      const start = Date.now();
      const [pt, m] = await Promise.allSettled([
        refreshPerTokenQueries(),
        refreshMasterQuery(),
      ]);
      const ptResult = pt.status === "fulfilled" ? pt.value : { error: (pt.reason as Error).message };
      const mResult  = m.status  === "fulfilled" ? m.value  : { error: (m.reason  as Error).message };
      console.log(`[dune] refresh done in ${Date.now() - start}ms | per-token: ${JSON.stringify(ptResult)} | master: ${JSON.stringify(mResult)}`);

      // Report cron failures to Sentry
      if (pt.status === "rejected") {
        Sentry.captureException(pt.reason, { tags: { source: "dune-cron", job: "per-token" } });
      }
      if (m.status === "rejected") {
        Sentry.captureException(m.reason, { tags: { source: "dune-cron", job: "master" } });
      }
    });

    console.log("[dune] cron scheduled: every 12 hours (00:00 & 12:00 UTC)");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Sentry error handler for caught errors in Server Components
export const onRequestError = Sentry.captureRequestError;
