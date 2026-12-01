import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeThreadPages,
  restoreCachedThreadPage,
  threadRowHeight,
  virtualListRange,
} from "./virtual-list.ts";

test("keeps a 10,000-thread mailbox inside a small render window", () => {
  assert.deepEqual(
    virtualListRange({
      count: 10_000,
      rowHeight: 40,
      scrollOffset: 200_000,
      viewportHeight: 800,
    }),
    { start: 4_992, end: 5_028 },
  );
});

test("clamps virtual windows at the start and end", () => {
  assert.deepEqual(
    virtualListRange({
      count: 120,
      rowHeight: 40,
      scrollOffset: -20,
      viewportHeight: 400,
    }),
    { start: 0, end: 18 },
  );
  assert.deepEqual(
    virtualListRange({
      count: 120,
      rowHeight: 40,
      scrollOffset: 4_760,
      viewportHeight: 400,
    }),
    { start: 111, end: 120 },
  );
});

test("matches row geometry to density and preview preferences", () => {
  assert.equal(threadRowHeight("comfortable", "one"), 40);
  assert.equal(threadRowHeight("comfortable", "two"), 52);
  assert.equal(threadRowHeight("compact", "hidden"), 34);
  assert.equal(threadRowHeight("compact", "two"), 44);
});

test("appends new pages without duplicating shifted provider results", () => {
  const current = [{ id: "one" }, { id: "two" }];
  assert.deepEqual(
    mergeThreadPages(
      current,
      [{ id: "two" }, { id: "three" }],
    ),
    [{ id: "one" }, { id: "two" }, { id: "three" }],
  );
  assert.strictEqual(mergeThreadPages(current, [{ id: "two" }]), current);
});

test("restores accumulated pages only while the server page is still current", () => {
  const first = {
    threads: [{ id: "one" }, { id: "two" }],
    total: 3,
    unread: 1,
    hasMore: true,
    nextCursor: "page-2",
  };
  const cached = {
    threads: [{ id: "one" }, { id: "two" }, { id: "three" }],
    total: 3,
    unread: 2,
    hasMore: false,
  };
  assert.deepEqual(restoreCachedThreadPage(first, cached), {
    ...cached,
    threads: first.threads.concat(cached.threads.slice(first.threads.length)),
    unread: 1,
  });
  const changedFirst = {
    ...first,
    threads: [{ id: "new" }, { id: "one" }],
  };
  assert.strictEqual(
    restoreCachedThreadPage(changedFirst, cached),
    changedFirst,
  );
});
