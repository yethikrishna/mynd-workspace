import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKGROUND_DAILY_LIMITS,
  consumeBackgroundUsage,
} from "../ai/background-budget.ts";
import { INSIGHT_MAX_AGE_MS, needsUnderstanding, threadFingerprint } from "./fingerprint.ts";
import { isAutomatedSender, ownerSentLast } from "./signals.ts";

const thread = { id: "t1", date: "2026-09-26T10:00:00.000Z", messageCount: 2 };

test("a fingerprint changes with new messages, not with reading", () => {
  const base = threadFingerprint(thread);
  assert.equal(base, threadFingerprint({ ...thread, unread: false, favorite: true }));
  assert.notEqual(base, threadFingerprint({ ...thread, messageCount: 3 }));
  assert.notEqual(base, threadFingerprint({ ...thread, date: "2026-09-26T11:00:00.000Z" }));
  assert.notEqual(base, threadFingerprint({ ...thread, id: "t2" }));
});

test("reclassifies new, changed, and day-old conversations only", () => {
  const now = Date.parse("2026-09-27T00:00:00.000Z");
  const fresh = { fingerprint: threadFingerprint(thread), analyzedAt: new Date(now - 60_000) };
  assert.equal(needsUnderstanding(thread, undefined, now), true);
  assert.equal(needsUnderstanding(thread, fresh, now), false);
  assert.equal(needsUnderstanding({ ...thread, messageCount: 3 }, fresh, now), true);
  assert.equal(
    needsUnderstanding(thread, { ...fresh, analyzedAt: new Date(now - INSIGHT_MAX_AGE_MS - 1) }, now),
    true,
  );
});

test("recognizes automated senders", () => {
  for (const email of ["noreply@github.com", "no-reply@x.io", "Do-Not-Reply@bank.com", "notifications@slack.com", "mailer-daemon@googlemail.com", "billing+eu@stripe.com", "receipts@uber.com"]) {
    assert.equal(isAutomatedSender(email), true, email);
  }
  for (const email of ["sam@example.com", "news.anchor@tv.com", "noah.park@company.com", "billy@example.com"]) {
    assert.equal(isAutomatedSender(email), false, email);
  }
});

test("detects when the owner wrote the last message", () => {
  const message = (email) => ({ from: { name: "", email } });
  assert.equal(ownerSentLast({ messages: [message("sam@x.com"), message("Ada@Redakt.local")] }, "ada@redakt.local"), true);
  assert.equal(ownerSentLast({ messages: [message("ada@redakt.local"), message("sam@x.com")] }, "ada@redakt.local"), false);
  assert.equal(ownerSentLast({ messages: [] }, "ada@redakt.local"), false);
});

test("the background budget resets daily and stops at the limit", () => {
  const monday = new Date("2026-09-28T09:00:00.000Z");
  let usage = { day: null, classify: 0, draft: 0 };
  for (let index = 0; index < BACKGROUND_DAILY_LIMITS.draft; index += 1) {
    const result = consumeBackgroundUsage(usage, "draft", monday);
    assert.equal(result.allowed, true);
    usage = result.usage;
  }
  assert.deepEqual(consumeBackgroundUsage(usage, "draft", monday), { allowed: false, usage });
  assert.equal(consumeBackgroundUsage(usage, "classify", monday).allowed, true);
  const tuesday = consumeBackgroundUsage(usage, "draft", new Date("2026-09-29T00:00:01.000Z"));
  assert.deepEqual(tuesday, { allowed: true, usage: { day: "2026-09-29", classify: 0, draft: 1 } });
});
