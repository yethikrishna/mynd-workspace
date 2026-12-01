import assert from "node:assert/strict";
import test from "node:test";
import {
  threadQueryFromSearch,
  threadQueryToSearch,
} from "./query-params.ts";

test("round-trips an opaque continuation cursor", () => {
  const serialized = threadQueryToSearch({
    q: "receipt",
    limit: 20,
    cursor: "gmail-page-token/+==",
  });
  assert.equal(serialized.get("cursor"), "gmail-page-token/+==");
  assert.deepEqual(threadQueryFromSearch(serialized), {
    q: "receipt",
    unread: false,
    hasAttachment: false,
    sort: "date",
    order: "desc",
    limit: 20,
    offset: 0,
    cursor: "gmail-page-token/+==",
  });
});

test("rejects oversized cursors at the route boundary", () => {
  const params = new URLSearchParams({ cursor: "x".repeat(2_049) });
  assert.equal(threadQueryFromSearch(params).cursor, undefined);
});
