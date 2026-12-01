import assert from "node:assert/strict";
import test from "node:test";
import {
  FOCUS_SNAPSHOT_MAX_AGE_MS,
  parseStoredFocusSnapshot,
  reconcileFocusSnapshot,
  serializeFocusSnapshot,
} from "./focus-snapshot.ts";

const now = Date.parse("2026-09-26T12:00:00.000Z");

function thread(id, overrides = {}) {
  return {
    id,
    folder: "inbox",
    subject: `Subject ${id}`,
    from: { name: "Sender", email: "sender@example.com" },
    snippet: "Snippet",
    date: "2026-09-26T10:00:00.000Z",
    unread: true,
    messageCount: 1,
    ...overrides,
  };
}

function item(id, category = "needs_reply", threadOverrides = {}) {
  return {
    threadId: id,
    category,
    reason: "A response appears to be waiting for you.",
    confidence: 0.9,
    thread: thread(id, threadOverrides),
  };
}

const snapshot = {
  analyzedAt: "2026-09-26T11:00:00.000Z",
  items: [item("a"), item("b", "informational")],
};

test("an unchanged inbox is fresh and keeps each classification", () => {
  const { result, stale } = reconcileFocusSnapshot(snapshot, [thread("a"), thread("b")], now);
  assert.equal(stale, false);
  assert.deepEqual(
    result.items.map((entry) => [entry.thread.id, entry.category]),
    [["a", "needs_reply"], ["b", "informational"]],
  );
  assert.equal(result.total, 2);
  assert.equal(result.analyzedAt, snapshot.analyzedAt);
});

test("takes current read and star state without reclassifying", () => {
  const { result, stale } = reconcileFocusSnapshot(
    snapshot,
    [thread("a", { unread: false, favorite: true }), thread("b")],
    now,
  );
  assert.equal(stale, false);
  assert.equal(result.items[0].thread.unread, false);
  assert.equal(result.items[0].thread.favorite, true);
});

test("drops conversations that left the inbox without going stale", () => {
  const { result, stale } = reconcileFocusSnapshot(snapshot, [thread("b")], now);
  assert.equal(stale, false);
  assert.deepEqual(result.items.map((entry) => entry.thread.id), ["b"]);
  assert.equal(result.total, 1);
});

test("new mail or a new reply marks the result stale", () => {
  assert.equal(
    reconcileFocusSnapshot(snapshot, [thread("c"), thread("a"), thread("b")], now).stale,
    true,
  );
  assert.equal(
    reconcileFocusSnapshot(
      snapshot,
      [thread("a", { date: "2026-09-26T11:30:00.000Z", messageCount: 2 }), thread("b")],
      now,
    ).stale,
    true,
  );
});

test("an old or malformed timestamp marks the result stale", () => {
  const inbox = [thread("a"), thread("b")];
  assert.equal(
    reconcileFocusSnapshot(snapshot, inbox, Date.parse(snapshot.analyzedAt) + FOCUS_SNAPSHOT_MAX_AGE_MS + 1).stale,
    true,
  );
  assert.equal(reconcileFocusSnapshot({ ...snapshot, analyzedAt: "never" }, inbox, now).stale, true);
});

test("round-trips a stored snapshot and rejects other shapes", () => {
  const stored = serializeFocusSnapshot({ ...snapshot, total: 2 });
  assert.deepEqual(parseStoredFocusSnapshot(stored), snapshot);
  assert.equal(parseStoredFocusSnapshot("not json"), null);
  assert.equal(parseStoredFocusSnapshot(JSON.stringify({ version: 2, ...snapshot })), null);
  assert.equal(
    parseStoredFocusSnapshot(JSON.stringify({ version: 1, analyzedAt: "x", items: [{ category: "deadline" }] })),
    null,
  );
});
