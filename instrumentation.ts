export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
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
    });

    console.log("[dune] cron scheduled: every 12 hours (00:00 & 12:00 UTC)");
  }
}
