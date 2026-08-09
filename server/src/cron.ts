import cron from "node-cron";
import { config } from "./config";
import { syncAllConnections } from "./services/sync.service";
import { logAudit } from "./utils/audit";

/**
 * Starts scheduled background jobs. Currently one job: the daily
 * platform sync (SYNC_CRON, default "0 6 * * *").
 */
export function startCronJobs(): void {
  if (config.nodeEnv === "test") return;

  const expr = config.syncCron;
  if (!cron.validate(expr)) {
    console.warn(`[cron] invalid SYNC_CRON expression "${expr}" — scheduled sync disabled`);
    return;
  }

  cron.schedule(
    expr,
    async () => {
      console.log("[cron] running scheduled platform sync…");
      const result = await syncAllConnections();
      console.log(`[cron] sync finished: ${result.ok}/${result.total} ok, ${result.failed} failed`);
      await logAudit(null, "cron.syncAll", result);
    },
    { name: "platform-sync" }
  );

  console.log(`[cron] scheduled platform sync: "${expr}"`);
}
