import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.ts";
import { createLogger } from "./logger.ts";
import { JobDataError } from "./queue.ts";

const token = "k".repeat(40);
const silent = createLogger("error", () => {});

function fakeQueue(overrides = {}) {
  const calls = [];
  return {
    calls,
    isReady: async () => true,
    isEnqueueable: (name) => name === "gmail.watch-renew",
    enqueue: async (name, data, options) => {
      calls.push({ name, data, options });
      return { id: "job-1" };
    },
    summaries: async () => [{ name: "gmail.watch-renew", ready: 1, deferred: 0, active: 0, failed: 0, total: 1 }],
    ...overrides,
  };
}

function post(app, path, body, auth = token) {
  return app.request(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("health is public and readiness follows the queue", async () => {
  let ready = true;
  const app = createApp({
    queue: fakeQueue({ isReady: async () => ready }),
    apiToken: token,
    log: silent,
  });
  assert.equal((await app.request("/healthz")).status, 200);
  assert.equal((await app.request("/readyz")).status, 200);
  ready = false;
  const response = await app.request("/readyz");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unavailable" });
});

test("the job API requires the bearer token", async () => {
  const queue = fakeQueue();
  const app = createApp({ queue, apiToken: token, log: silent });
  assert.equal((await post(app, "/v1/jobs/gmail.watch-renew", {}, null)).status, 401);
  assert.equal((await post(app, "/v1/jobs/gmail.watch-renew", {}, "x".repeat(40))).status, 401);
  assert.equal((await app.request("/v1/queues")).status, 401);
  assert.equal(queue.calls.length, 0);
});

test("enqueues a job with its options", async () => {
  const queue = fakeQueue();
  const app = createApp({ queue, apiToken: token, log: silent });
  const response = await post(app, "/v1/jobs/gmail.watch-renew", {
    data: { mailAccountId: "a1", userId: "u1" },
    startAfterSeconds: 30,
  });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { id: "job-1", deduplicated: false });
  assert.deepEqual(queue.calls, [
    {
      name: "gmail.watch-renew",
      data: { mailAccountId: "a1", userId: "u1" },
      options: { startAfterSeconds: 30 },
    },
  ]);
});

test("reports a deduplicated job", async () => {
  const app = createApp({
    queue: fakeQueue({ enqueue: async () => ({ id: null }) }),
    apiToken: token,
    log: silent,
  });
  const response = await post(app, "/v1/jobs/gmail.watch-renew", { data: {} });
  assert.deepEqual(await response.json(), { id: null, deduplicated: true });
});

test("rejects unknown jobs, bad bodies, and bad job data", async () => {
  const app = createApp({
    queue: fakeQueue({
      enqueue: async (name) => {
        throw new JobDataError(name, ["mailAccountId: Required"]);
      },
    }),
    apiToken: token,
    log: silent,
  });
  assert.equal((await post(app, "/v1/jobs/internal.only", {})).status, 404);
  assert.equal((await post(app, "/v1/jobs/gmail.watch-renew", "not json")).status, 400);
  assert.equal(
    (await post(app, "/v1/jobs/gmail.watch-renew", { data: {}, extra: true })).status,
    400,
  );
  assert.equal(
    (await post(app, "/v1/jobs/gmail.watch-renew", { startAfterSeconds: -1 })).status,
    400,
  );
  const invalid = await post(app, "/v1/jobs/gmail.watch-renew", { data: {} });
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), {
    error: "Invalid job data.",
    issues: ["mailAccountId: Required"],
  });
});

test("rejects oversized bodies", async () => {
  const app = createApp({ queue: fakeQueue(), apiToken: token, log: silent });
  const response = await post(app, "/v1/jobs/gmail.watch-renew", {
    data: { blob: "x".repeat(70 * 1024) },
  });
  assert.equal(response.status, 413);
});

test("hides internal errors", async () => {
  const lines = [];
  const app = createApp({
    queue: fakeQueue({
      summaries: async () => {
        throw new Error("connection refused at 10.0.0.1");
      },
    }),
    apiToken: token,
    log: createLogger("error", (line) => lines.push(JSON.parse(line))),
  });
  const response = await app.request("/v1/queues", {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Internal error." });
  assert.equal(lines[0].message, "unhandled request error");
});

test("reports reply stats behind the token", async () => {
  const app = createApp({
    queue: fakeQueue(),
    apiToken: token,
    log: silent,
    replyStats: async (days) => ({ since: `${days}d`, outcomes: { sent_as_is: 3 }, usedRate: 0.5 }),
  });
  const headers = { authorization: `Bearer ${token}` };
  assert.equal((await app.request("/v1/stats/replies")).status, 401);
  assert.deepEqual(await (await app.request("/v1/stats/replies?days=7", { headers })).json(), {
    since: "7d",
    outcomes: { sent_as_is: 3 },
    usedRate: 0.5,
  });
  assert.equal((await app.request("/v1/stats/replies?days=0", { headers })).status, 400);
});
