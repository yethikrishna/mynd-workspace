import assert from "node:assert/strict";
import test from "node:test";
import { planReply } from "./reply-policy.ts";

const base = { replyProbability: 0.9, fingerprint: "f1", existing: undefined, suppressed: false };

test("drafts when a reply is likely and nothing is prepared", () => {
  assert.deepEqual(planReply(base), { draft: true });
  assert.deepEqual(planReply({ ...base, replyProbability: 0.7 }), { draft: true });
});

test("skips unlikely or unscored conversations", () => {
  assert.deepEqual(planReply({ ...base, replyProbability: 0.69 }), { draft: false, reason: "unlikely" });
  assert.deepEqual(planReply({ ...base, replyProbability: null }), { draft: false, reason: "no_signal" });
  assert.deepEqual(planReply({ ...base, replyProbability: 0.8, threshold: 0.85 }), { draft: false, reason: "unlikely" });
});

test("does not redraft the same conversation state", () => {
  for (const [status, reason] of [["ready", "prepared"], ["inserted", "prepared"], ["dismissed", "dismissed"], ["used", "used"]]) {
    assert.deepEqual(planReply({ ...base, existing: { fingerprint: "f1", status } }), { draft: false, reason });
  }
});

test("a new message makes a dismissed conversation eligible again", () => {
  assert.deepEqual(planReply({ ...base, existing: { fingerprint: "f0", status: "dismissed" } }), { draft: true });
});

test("a suppressed sender gets no draft", () => {
  assert.deepEqual(planReply({ ...base, suppressed: true }), { draft: false, reason: "suppressed" });
});
