import assert from "node:assert/strict";
import test from "node:test";
import { enqueueWorkerJob } from "./worker-client.ts";

const config = { url: "http://redakt-worker.railway.internal:8080", token: "secret-token" };

test("posts the job with the bearer token", async () => {
  let request;
  const result = await enqueueWorkerJob(
    config,
    "gmail.watch-renew",
    { mailAccountId: "a1", userId: "u1" },
    { startAfterSeconds: 30 },
    async (url, init) => {
      request = { url: String(url), init };
      return Response.json({ id: "job-1", deduplicated: false }, { status: 202 });
    },
  );
  assert.deepEqual(result, { status: "queued", id: "job-1" });
  assert.equal(request.url, "http://redakt-worker.railway.internal:8080/v1/jobs/gmail.watch-renew");
  assert.equal(request.init.headers.authorization, "Bearer secret-token");
  assert.deepEqual(JSON.parse(request.init.body), {
    data: { mailAccountId: "a1", userId: "u1" },
    startAfterSeconds: 30,
  });
});

test("reports deduplicated jobs", async () => {
  const result = await enqueueWorkerJob(config, "job", {}, {}, async () =>
    Response.json({ id: null, deduplicated: true }, { status: 202 }),
  );
  assert.deepEqual(result, { status: "deduplicated" });
});

test("never throws when the worker is missing, rejecting, or down", async () => {
  assert.deepEqual(await enqueueWorkerJob(null, "job", {}), {
    status: "unavailable",
    reason: "not_configured",
  });
  assert.deepEqual(
    await enqueueWorkerJob(config, "job", {}, {}, async () =>
      Response.json({ error: "Unauthorized" }, { status: 401 }),
    ),
    { status: "unavailable", reason: "http_401" },
  );
  assert.deepEqual(
    await enqueueWorkerJob(config, "job", {}, {}, async () => {
      throw new TypeError("fetch failed");
    }),
    { status: "unavailable", reason: "network" },
  );
  const timeout = new Error("timed out");
  timeout.name = "TimeoutError";
  assert.deepEqual(
    await enqueueWorkerJob(config, "job", {}, {}, async () => {
      throw timeout;
    }),
    { status: "unavailable", reason: "timeout" },
  );
});
