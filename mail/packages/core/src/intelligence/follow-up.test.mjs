import assert from "node:assert/strict";
import test from "node:test";
import { followUpDays } from "./follow-up.ts";

const now = Date.parse("2026-09-26T12:00:00.000Z");
const item = (category, date) => ({ category, thread: { date } });

test("nudges waiting conversations after three quiet days", () => {
  assert.equal(followUpDays(item("waiting", "2026-09-23T12:00:00.000Z"), now), 3);
  assert.equal(followUpDays(item("waiting", "2026-09-16T08:00:00.000Z"), now), 10);
  assert.equal(followUpDays(item("waiting", "2026-09-24T12:00:00.000Z"), now), null);
});

test("never nudges other categories or bad dates", () => {
  assert.equal(followUpDays(item("needs_reply", "2026-09-01T00:00:00.000Z"), now), null);
  assert.equal(followUpDays(item("waiting", "not a date"), now), null);
});
