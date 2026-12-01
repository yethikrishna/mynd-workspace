import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { PgBoss } from "pg-boss";
import { z } from "zod";
import { PermanentJobError, defineJob } from "./jobs/job.ts";
import { createLogger } from "./logger.ts";
import { DEAD_LETTER_QUEUE, createJobQueue } from "./queue.ts";

// Runs against a real Postgres: WORKER_TEST_DATABASE_URL=postgres://... pnpm test
const databaseUrl = process.env.WORKER_TEST_DATABASE_URL;
const schema = `pgboss_test_${process.pid}`;
const silent = createLogger("error", () => {});

let finishSlowJob;
const slowJobStarted = Promise.withResolvers();

const probe = defineJob({
  name: "test.probe",
  description: "test",
  data: z.strictObject({ key: z.string(), mode: z.enum(["ok", "retry", "permanent", "slow"]) }),
  policy: "stately",
  singletonKey: (data) => data.key,
  retryLimit: 1,
  retryDelaySeconds: 1,
  retryDelayMaxSeconds: 1,
  timeoutSeconds: 60,
  concurrency: 2,
  enqueueable: true,
  async run(data) {
    if (data.mode === "retry") throw new Error("temporary failure");
    if (data.mode === "permanent") throw new PermanentJobError("cannot succeed");
    if (data.mode === "slow") {
      slowJobStarted.resolve();
      await new Promise((resolve) => {
        finishSlowJob = resolve;
      });
    }
    return { key: data.key };
  },
});

let boss;
let queue;
let db;

async function jobs(where = "true") {
  const { rows } = await db.query(
    `select name, state, retry_count, singleton_key, data from ${schema}.job where ${where} order by created_on`,
  );
  return rows;
}

async function waitFor(check, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for condition.");
}

before(async () => {
  if (!databaseUrl) return;
  db = new pg.Pool({ connectionString: databaseUrl });
  boss = new PgBoss({ connectionString: databaseUrl, schema, max: 4 });
  queue = createJobQueue({ boss, jobs: [probe], log: silent });
  await queue.start();
});

after(async () => {
  if (!databaseUrl) return;
  await queue.stop(5_000);
  await db.query(`drop schema if exists ${schema} cascade`);
  await db.end();
});

test("completes, dedupes, retries, and dead-letters against Postgres", { skip: !databaseUrl }, async () => {
  const first = await queue.enqueue("test.probe", { key: "a", mode: "ok" }, { startAfterSeconds: 2 });
  const duplicate = await queue.enqueue("test.probe", { key: "a", mode: "ok" });
  assert.ok(first.id);
  assert.equal(duplicate.id, null);

  await queue.enqueue("test.probe", { key: "b", mode: "retry" });
  await queue.enqueue("test.probe", { key: "c", mode: "permanent" });

  await waitFor(async () => (await jobs("singleton_key = 'a' and state = 'completed'")).length === 1);
  await waitFor(async () => (await jobs("singleton_key = 'b' and state = 'failed'")).length === 1);
  const [retried] = await jobs("singleton_key = 'b'");
  assert.equal(retried.retry_count, 1);

  const [permanent] = await waitFor(async () => {
    const rows = await jobs("singleton_key = 'c' and state = 'failed'");
    return rows.length ? rows : null;
  });
  assert.equal(permanent.retry_count, 0, "a permanent failure skips its retries");
  // Both exhausted jobs land in the dead-letter queue with their payloads.
  const deadLetters = await waitFor(async () => {
    const rows = await jobs(`name = '${DEAD_LETTER_QUEUE}'`);
    return rows.length === 2 ? rows : null;
  });
  assert.deepEqual(deadLetters.map((row) => row.data.key).sort(), ["b", "c"]);
});

test("stopping waits for an active job to finish", { skip: !databaseUrl }, async () => {
  await queue.enqueue("test.probe", { key: "slow", mode: "slow" });
  await slowJobStarted.promise;
  const stopping = queue.stop(10_000);
  assert.equal(await queue.isReady(), false);
  setTimeout(() => finishSlowJob(), 500);
  await stopping;
  const [slow] = await jobs("singleton_key = 'slow'");
  assert.equal(slow.state, "completed");
});
