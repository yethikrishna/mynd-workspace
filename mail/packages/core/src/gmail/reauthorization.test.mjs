import assert from "node:assert/strict";
import test from "node:test";
import {
  GmailCredentialError,
  requiresGmailReauthorization,
} from "./reauthorization.ts";

test("recognizes an OAuth credential failure", () => {
  assert.equal(requiresGmailReauthorization(new GmailCredentialError()), true);
});

test("recognizes Gmail authorization responses", () => {
  for (const [status, reasons] of [
    [401, []],
    [403, ["insufficientPermissions"]],
  ]) {
    assert.equal(
      requiresGmailReauthorization(
        Object.assign(new Error("denied"), { status, reasons })
      ),
      true
    );
  }
});

test("does not treat unrelated provider failures as reauthorization", () => {
  assert.equal(
    requiresGmailReauthorization(
      Object.assign(new Error("unavailable"), { status: 503 })
    ),
    false
  );
});
