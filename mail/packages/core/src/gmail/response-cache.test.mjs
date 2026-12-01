import assert from "node:assert/strict";
import test from "node:test";
import { ResponseCache } from "./response-cache.ts";

test("reuses an entry only while its version matches", () => {
  const cache = new ResponseCache();
  cache.set("thread", "v1 body", { ttlMs: 1000, version: "1" });
  assert.equal(cache.get("thread", "1"), "v1 body");
  assert.equal(cache.get("thread", "2"), undefined);
  assert.equal(cache.get("thread"), undefined);
});

test("expires entries", () => {
  let now = 0;
  const cache = new ResponseCache({ now: () => now });
  cache.set("list", "page", { ttlMs: 100 });
  now = 99;
  assert.equal(cache.get("list"), "page");
  now = 100;
  assert.equal(cache.get("list"), undefined);
});

test("evicts the least recently used entry", () => {
  const cache = new ResponseCache({ maxEntries: 2 });
  cache.set("a", 1, { ttlMs: 1000 });
  cache.set("b", 2, { ttlMs: 1000 });
  cache.get("a");
  cache.set("c", 3, { ttlMs: 1000 });
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("b"), undefined);
});

test("keeps total size under the limit", () => {
  const cache = new ResponseCache({ maxSize: 10 });
  cache.set("a", "x", { ttlMs: 1000, size: 6 });
  cache.set("b", "y", { ttlMs: 1000, size: 6 });
  cache.set("huge", "z", { ttlMs: 1000, size: 11 });
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("b"), "y");
  assert.equal(cache.get("huge"), undefined);
});

test("drops every entry under a prefix", () => {
  const cache = new ResponseCache();
  cache.set("m1:list", 1, { ttlMs: 1000 });
  cache.set("m1:labels", 2, { ttlMs: 1000 });
  cache.set("m2:list", 3, { ttlMs: 1000 });
  cache.deletePrefix("m1:");
  assert.equal(cache.get("m1:list"), undefined);
  assert.equal(cache.get("m1:labels"), undefined);
  assert.equal(cache.get("m2:list"), 3);
});
