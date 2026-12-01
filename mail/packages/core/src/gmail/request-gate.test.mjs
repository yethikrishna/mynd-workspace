import assert from "node:assert/strict";
import test from "node:test";
import { isGmailRateLimitError, RequestGate } from "./request-gate.ts";

function apiError(status, { reasons = [], code, retryAfterSeconds } = {}) {
  return Object.assign(new Error(`Google API failed (${status})`), {
    status,
    reasons,
    code,
    retryAfterSeconds,
  });
}

test("recognizes Gmail rate limits", () => {
  assert.equal(isGmailRateLimitError(apiError(429)), true);
  assert.equal(
    isGmailRateLimitError(apiError(403, { reasons: ["userRateLimitExceeded"] })),
    true,
  );
  assert.equal(
    isGmailRateLimitError(apiError(403, { code: "RESOURCE_EXHAUSTED" })),
    true,
  );
  assert.equal(
    isGmailRateLimitError(apiError(403, { reasons: ["insufficientPermissions"] })),
    false,
  );
  assert.equal(isGmailRateLimitError(apiError(500)), false);
});

test("caps concurrent requests for one mailbox", async () => {
  const gate = new RequestGate({ concurrency: 2 });
  let active = 0;
  let peak = 0;
  await Promise.all(
    Array.from({ length: 6 }, () =>
      gate.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
      }),
    ),
  );
  assert.equal(peak, 2);
});

test("backs off and retries after a rate limit", async () => {
  let now = 0;
  const waits = [];
  const gate = new RequestGate({
    baseDelayMs: 100,
    now: () => now,
    sleep: async (ms) => {
      waits.push(ms);
      now += ms;
    },
  });
  let calls = 0;
  const result = await gate.run(async () => {
    calls += 1;
    if (calls < 3) throw apiError(429);
    return "ok";
  });
  assert.equal(result, "ok");
  assert.deepEqual(waits, [100, 200]);
});

test("honors Retry-After and gives up after the retry limit", async () => {
  let now = 0;
  const waits = [];
  const gate = new RequestGate({
    retries: 1,
    now: () => now,
    sleep: async (ms) => {
      waits.push(ms);
      now += ms;
    },
  });
  await assert.rejects(
    gate.run(async () => {
      throw apiError(429, { retryAfterSeconds: 2 });
    }),
    (error) => error.status === 429,
  );
  assert.deepEqual(waits, [2000]);
});

test("does not retry other failures", async () => {
  const gate = new RequestGate();
  let calls = 0;
  await assert.rejects(
    gate.run(async () => {
      calls += 1;
      throw apiError(401);
    }),
  );
  assert.equal(calls, 1);
});

test("fails fast instead of queueing past the wait limit", async () => {
  const gate = new RequestGate({ concurrency: 1, maxWaitMs: 20 });
  let release;
  const first = gate.run(
    () => new Promise((resolve) => {
      release = resolve;
    }),
  );
  await assert.rejects(
    gate.run(async () => "late"),
    (error) => error.name === "GmailBusyError",
  );
  release("done");
  assert.equal(await first, "done");
  // The slot is free again for the next caller.
  assert.equal(await gate.run(async () => "next"), "next");
});

test("hands a freed slot to the next live waiter", async () => {
  const gate = new RequestGate({ concurrency: 1, maxWaitMs: 1000 });
  let release;
  const first = gate.run(
    () => new Promise((resolve) => {
      release = resolve;
    }),
  );
  const second = gate.run(async () => "second");
  setTimeout(() => release("first"), 10);
  assert.equal(await first, "first");
  assert.equal(await second, "second");
});
