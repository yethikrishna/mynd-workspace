import assert from "node:assert/strict";
import test from "node:test";
import {
  DEMO_SANDBOX_IDLE_TTL_MS,
  selectSandboxUserIdsToEvict,
} from "./sandbox-retention.ts";

test("evicts idle sandbox users while preserving the current visitor", () => {
  const now = DEMO_SANDBOX_IDLE_TTL_MS + 10_000;
  const sessions = new Map([
    ["sandbox_idle", 1],
    ["sandbox_current", 1],
    ["sandbox_fresh", now - 1_000],
  ]);

  assert.deepEqual(
    selectSandboxUserIdsToEvict(sessions, "sandbox_current", now),
    ["sandbox_idle"],
  );
});

test("evicts the least recently used visitor before exceeding the hard cap", () => {
  const sessions = new Map([
    ["sandbox_oldest", 1_000],
    ["sandbox_middle", 2_000],
    ["sandbox_newest", 3_000],
  ]);

  assert.deepEqual(
    selectSandboxUserIdsToEvict(
      sessions,
      "sandbox_incoming",
      4_000,
      3,
      10_000,
    ),
    ["sandbox_oldest"],
  );
});

test("does not evict when an existing visitor refreshes a full pool", () => {
  const sessions = new Map([
    ["sandbox_first", 1_000],
    ["sandbox_current", 2_000],
  ]);

  assert.deepEqual(
    selectSandboxUserIdsToEvict(
      sessions,
      "sandbox_current",
      3_000,
      2,
      10_000,
    ),
    [],
  );
});
