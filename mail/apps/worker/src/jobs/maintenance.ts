import { z } from "zod";
import { runRetention } from "@redakt/core/data/maintenance";
import { defineJob } from "./job.ts";

export const maintenanceCleanup = defineJob({
  name: "maintenance.cleanup",
  description: "Deletes expired prepared replies, old insights, and old outcomes.",
  data: z.strictObject({}),
  policy: "exclusive",
  retryLimit: 3,
  retryDelaySeconds: 5 * 60,
  retryDelayMaxSeconds: 60 * 60,
  timeoutSeconds: 10 * 60,
  concurrency: 1,
  schedule: { cron: "41 3 * * *", data: {} },
  enqueueable: true,
  run: () => runRetention(),
});
