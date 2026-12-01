import assert from "node:assert/strict";
import test from "node:test";
import {
  createMockFocusCollections,
  createMockFocusResult,
} from "./focus-mock.ts";

function thread(id, subject) {
  return {
    id,
    folder: "inbox",
    subject,
    from: { name: "Sender", email: "sender@example.com" },
    snippet: "Preview",
    date: "2026-09-03T12:00:00.000Z",
    unread: true,
    messageCount: 1,
  };
}

test("creates provider-shaped sample collections only when none exist", () => {
  assert.deepEqual(createMockFocusCollections("hosted", []), [
    { id: "focus-sample-projects", name: "Projects", kind: "folder" },
    { id: "focus-sample-receipts", name: "Receipts", kind: "folder" },
  ]);
  const existing = [{ id: "label-1", name: "Work", kind: "label" }];
  assert.equal(createMockFocusCollections("gmail", existing), existing);
});

test("classifies demo conversations without an AI provider call", () => {
  const collections = createMockFocusCollections("hosted", []);
  const result = createMockFocusResult(
    [
      thread("thr_design", "Review: tab connectors"),
      thread("thr_hire", "Onsite for Nia"),
      thread("thr_notes", "Notes from Thursday"),
      thread("thr_welcome", "Welcome"),
      thread("thr_early", "Early access"),
    ],
    collections,
    new Date("2026-09-03T12:00:00.000Z"),
  );

  assert.deepEqual(
    result.items.map((item) => item.category),
    ["needs_reply", "deadline", "waiting", "informational", "low_priority"],
  );
  assert.equal(result.items[0].confidence, 0.96);
  assert.equal(
    result.items[0].reason,
    "A response, approval, or decision appears to be waiting for you.",
  );
  assert.equal(result.total, 5);
});
