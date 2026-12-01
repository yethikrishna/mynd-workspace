import assert from "node:assert/strict";
import test from "node:test";
import { ConfigError, loadConfig } from "./config.ts";

const valid = {
  DATABASE_URL: "postgres://redakt:secret@localhost:5432/redakt",
  DEMO_MODE: "false",
  WORKER_API_TOKEN: "t".repeat(32),
};

test("applies defaults for a minimal environment", () => {
  assert.deepEqual(loadConfig(valid), {
    port: 8080,
    host: "::",
    databaseUrl: valid.DATABASE_URL,
    apiToken: valid.WORKER_API_TOKEN,
    logLevel: "info",
    bossSchema: "pgboss",
    bossPoolMax: 5,
    shutdownTimeoutMs: 45_000,
  });
});

test("rejects an out-of-range reply threshold", () => {
  assert.throws(() => loadConfig({ ...valid, REPLY_PROBABILITY_THRESHOLD: "1.5" }), ConfigError);
  assert.doesNotThrow(() => loadConfig({ ...valid, REPLY_PROBABILITY_THRESHOLD: "0.8" }));
});

test("rejects demo mode, short tokens, and bad schemas without echoing values", () => {
  const secret = "short-secret-value";
  assert.throws(
    () =>
      loadConfig({
        ...valid,
        DEMO_MODE: "true",
        WORKER_API_TOKEN: secret,
        PGBOSS_SCHEMA: "Drop Table",
      }),
    (error) => {
      assert.ok(error instanceof ConfigError);
      assert.equal(error.issues.length, 3);
      assert.ok(!error.message.includes(secret));
      return true;
    },
  );
});
