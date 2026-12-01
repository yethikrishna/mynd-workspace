import assert from "node:assert/strict";
import test from "node:test";
import { formatRelativeWhen } from "./format.ts";

const now = new Date("2026-09-03T12:00:00.000Z");

test("formats deadlines using one relative-time vocabulary", () => {
  assert.equal(formatRelativeWhen("2026-09-03T12:45:00.000Z", now), "in 45 minutes");
  assert.equal(formatRelativeWhen("2026-09-03T17:00:00.000Z", now), "in 5 hours");
  assert.equal(formatRelativeWhen("2026-09-04T12:00:00.000Z", now), "in 1 day");
  assert.equal(formatRelativeWhen("2026-09-01T12:00:00.000Z", now), "2 days ago");
});

test("handles immediate and invalid deadlines", () => {
  assert.equal(formatRelativeWhen("2026-09-03T12:00:10.000Z", now), "now");
  assert.equal(formatRelativeWhen("not-a-date", now), "");
});
