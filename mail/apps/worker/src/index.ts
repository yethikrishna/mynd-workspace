import { serve } from "@hono/node-server";
import { PgBoss } from "pg-boss";
import { countReplyOutcomes } from "@redakt/core/data/reply-outcomes";
import { closeDb } from "@redakt/core/db";
import { usedReplyRate } from "@redakt/core/intelligence/reply-feedback";
import { createApp } from "./app.ts";
import { ConfigError, loadConfig, type WorkerConfig } from "./config.ts";
import { jobs } from "./jobs/index.ts";
import { createLogger } from "./logger.ts";
import { createJobQueue } from "./queue.ts";

// The Docker build runs this to prove every bundled import resolves.
if (process.argv.includes("--self-check")) {
  console.log(`self-check ok: ${jobs.length} jobs`);
  process.exit(0);
}

let config: WorkerConfig;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
}

const log = createLogger(config.logLevel).child({ service: "redakt-worker" });

const boss = new PgBoss({
  connectionString: config.databaseUrl,
  schema: config.bossSchema,
  max: config.bossPoolMax,
  application_name: "redakt-worker",
});
const queue = createJobQueue({ boss, jobs, log });
const app = createApp({
  queue,
  apiToken: config.apiToken,
  log,
  replyStats: async (days) => {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const outcomes = await countReplyOutcomes(since);
    return { since: since.toISOString(), outcomes, usedRate: usedReplyRate(outcomes) };
  },
});

let shuttingDown = false;
async function shutdown(reason: string, exitCode: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info("shutting down", { reason });
  const forceExit = setTimeout(() => {
    log.error("shutdown timed out; exiting");
    process.exit(1);
  }, config.shutdownTimeoutMs + 5_000);
  forceExit.unref();
  try {
    // Stop taking jobs first and let active ones finish. The HTTP server keeps
    // answering meanwhile, and /readyz reports unavailable.
    await queue.stop(config.shutdownTimeoutMs);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
    log.info("shutdown complete");
  } catch (error) {
    log.error("shutdown failed", { error });
    exitCode = 1;
  }
  process.exit(exitCode);
}

process.on("SIGTERM", () => void shutdown("SIGTERM", 0));
process.on("SIGINT", () => void shutdown("SIGINT", 0));
process.on("unhandledRejection", (error) => {
  log.error("unhandled rejection", { error });
  void shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  log.error("uncaught exception", { error });
  void shutdown("uncaughtException", 1);
});

const server = serve(
  { fetch: app.fetch, port: config.port, hostname: config.host },
  (info) => log.info("http listening", { address: info.address, port: info.port }),
);

try {
  await queue.start();
} catch (error) {
  log.error("queue failed to start", { error });
  await shutdown("startup failure", 1);
}
