import assert from "node:assert/strict";
import test from "node:test";
import {
  createDemoSandboxId,
  isDemoSandboxId,
} from "./session-cookie.ts";

test("creates a namespaced sandbox id from a UUID", () => {
  const id = createDemoSandboxId(
    () => "123e4567-e89b-42d3-a456-426614174000",
  );
  assert.equal(id, "sandbox_123e4567-e89b-42d3-a456-426614174000");
  assert.equal(isDemoSandboxId(id), true);
});

test("rejects arbitrary demo cookie values", () => {
  assert.equal(isDemoSandboxId("demo"), false);
  assert.equal(isDemoSandboxId("sandbox_not-a-uuid"), false);
  assert.equal(isDemoSandboxId(undefined), false);
});
