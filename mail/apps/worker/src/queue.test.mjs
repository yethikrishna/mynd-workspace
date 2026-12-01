import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { PermanentJobError, defineJob } from "./jobs/job.ts";
import { createLogger } from "./logger.ts";
import { DEAD_LETTER_QUEUE, JobDataError, UnknownJobError, createJobQueue } from "./queue.ts";

const silent = createLogger("error", () => {});

function fakeBoss({ existingQueues = [], schedules = [] } = {}) {
  const queues = new Map(existingQueues.map((name) => [name, { name }]));
  const state = {
    created: [],
    updated: [],
    scheduled: [],
    unscheduled: [],
    sent: [],
    workers: new Map(),
    stopped: null,
  };
  return {
    state,
    on() {},
    async start() {},
    async stop(options) {
      state.stopped = options;
    },
    async getQueue(name) {
      return queues.get(name) ?? null;
    },
    async createQueue(name, options) {
      queues.set(name, { name, ...options });
      state.created.push({ name, ...options });
    },
    async updateQueue(name, options) {
      state.updated.push({ name, ...options });
    },
    async schedule(name, cron, data, options) {
      state.scheduled.push({ name, cron, data, options });
    },
    async getSchedules() {
      return schedules;
    },
    async unschedule(name, key) {
      state.unscheduled.push({ name, key });
    },
    async send(name, data, options) {
      state.sent.push({ name, data, options });
      return `id-${state.sent.length}`;
    },
    async work(name, options, handler) {
      state.workers.set(name, { options, handler });
      return name;
    },
    getDb() {
      return { executeSql: async () => ({ rows: [] }) };
    },
    async getQueues() {
      return [];
    },
  };
}

const renew = defineJob({
  name: "account.renew",
  description: "test",
  data: z.strictObject({ accountId: z.string() }),
  policy: "stately",
  singletonKey: (data) => data.accountId,
  retryLimit: 5,
  retryDelaySeconds: 30,
  retryDelayMaxSeconds: 3_600,
  timeoutSeconds: 120,
  concurrency: 4,
  enqueueable: true,
  async run(data) {
    if (data.accountId === "gone") throw new PermanentJobError("Account removed.");
    if (data.accountId === "flaky") throw new Error("Gmail timed out.");
    return { renewed: data.accountId };
  },
});

const sweep = defineJob({
  name: "account.sweep",
  description: "test",
  data: z.strictObject({}),
  policy: "exclusive",
  retryLimit: 1,
  retryDelaySeconds: 60,
  retryDelayMaxSeconds: 600,
  timeoutSeconds: 300,
  concurrency: 1,
  schedule: { cron: "0 * * * *", data: {} },
  enqueueable: false,
  async run(_data, { enqueue }) {
    await enqueue("account.renew", { accountId: "a1" });
    return 1;
  },
});

async function runOne(boss, name, data) {
  const [result] = await boss.state.workers
    .get(name)
    .handler([{ id: "job-1", name, data, signal: new AbortController().signal }]);
  return result;
}

test("creates queues with a dead-letter target and registers workers", async () => {
  const boss = fakeBoss();
  const queue = createJobQueue({ boss, jobs: [renew, sweep], log: silent });
  await queue.start();

  assert.deepEqual(boss.state.created.map((entry) => entry.name), [
    DEAD_LETTER_QUEUE,
    "account.renew",
    "account.sweep",
  ]);
  assert.deepEqual(boss.state.created[1], {
    name: "account.renew",
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
    retryDelayMax: 3_600,
    expireInSeconds: 120,
    policy: "stately",
    deadLetter: DEAD_LETTER_QUEUE,
  });
  assert.equal(boss.state.workers.get("account.renew").options.localConcurrency, 4);
  assert.equal(boss.state.workers.get("account.renew").options.perJobResults, true);
  assert.deepEqual(boss.state.scheduled, [
    { name: "account.sweep", cron: "0 * * * *", data: {}, options: { tz: "UTC" } },
  ]);
  assert.equal(await queue.isReady(), true);
});

test("updates retry settings on existing queues and removes stale schedules", async () => {
  const boss = fakeBoss({
    existingQueues: [DEAD_LETTER_QUEUE, "account.renew", "account.sweep"],
    schedules: [
      { name: "account.sweep", key: "" },
      { name: "retired.job", key: "" },
    ],
  });
  await createJobQueue({ boss, jobs: [renew, sweep], log: silent }).start();

  assert.deepEqual(boss.state.created, []);
  assert.ok(boss.state.updated.every((entry) => !("policy" in entry) && !("deadLetter" in entry)));
  assert.equal(boss.state.updated.find((entry) => entry.name === "account.renew").retryLimit, 5);
  assert.deepEqual(boss.state.unscheduled, [{ name: "retired.job", key: "" }]);
});

test("validates data and applies the singleton key when enqueueing", async () => {
  const boss = fakeBoss();
  const queue = createJobQueue({ boss, jobs: [renew, sweep], log: silent });
  await queue.enqueue("account.renew", { accountId: "a1" }, { startAfterSeconds: 30, priority: 5 });
  assert.deepEqual(boss.state.sent, [
    {
      name: "account.renew",
      data: { accountId: "a1" },
      options: { singletonKey: "a1", startAfter: 30, priority: 5 },
    },
  ]);
  await assert.rejects(queue.enqueue("account.renew", { accountId: 1 }), JobDataError);
  await assert.rejects(queue.enqueue("missing", {}), UnknownJobError);
  assert.equal(queue.isEnqueueable("account.renew"), true);
  assert.equal(queue.isEnqueueable("account.sweep"), false);
});

test("maps outcomes to completed, retry, and dead-letter", async () => {
  const boss = fakeBoss();
  await createJobQueue({ boss, jobs: [renew, sweep], log: silent }).start();

  assert.deepEqual(await runOne(boss, "account.renew", { accountId: "a1" }), {
    id: "job-1",
    status: "completed",
    output: { renewed: "a1" },
  });
  assert.equal((await runOne(boss, "account.renew", { accountId: "flaky" })).status, "failed");
  assert.equal((await runOne(boss, "account.renew", { accountId: "gone" })).status, "deadletter");
  assert.equal((await runOne(boss, "account.renew", { wrong: true })).status, "deadletter");
});

test("jobs can fan out through the context", async () => {
  const boss = fakeBoss();
  await createJobQueue({ boss, jobs: [renew, sweep], log: silent }).start();
  const result = await runOne(boss, "account.sweep", {});
  assert.deepEqual(result.output, { value: 1 });
  assert.deepEqual(boss.state.sent.map((entry) => entry.options.singletonKey), ["a1"]);
});

test("stops gracefully once and then reports not ready", async () => {
  const boss = fakeBoss();
  const queue = createJobQueue({ boss, jobs: [renew], log: silent });
  await queue.start();
  await queue.stop(10_000);
  await queue.stop(10_000);
  assert.deepEqual(boss.state.stopped, { graceful: true, timeout: 10_000 });
  assert.equal(await queue.isReady(), false);
});

test("rejects duplicate and reserved job names", () => {
  assert.throws(() => createJobQueue({ boss: fakeBoss(), jobs: [renew, renew], log: silent }));
  assert.throws(() =>
    createJobQueue({ boss: fakeBoss(), jobs: [{ ...renew, name: DEAD_LETTER_QUEUE }], log: silent }),
  );
});
