import assert from "node:assert/strict";
import test from "node:test";
import {
  isSenderSuppressed,
  replySimilarity,
  sentOutcome,
  suggestionText,
  usedReplyRate,
} from "./reply-feedback.ts";

test("measures how much of a prepared reply was kept", () => {
  const prepared = "Thanks Sam, Thursday at 3 works for me.";
  assert.equal(replySimilarity(prepared, prepared), 1);
  assert.equal(replySimilarity(prepared, "thanks sam — thursday at 3 works for me!"), 1);
  assert.ok(replySimilarity(prepared, "Thanks Sam, Thursday at 3 works for me. See you then.") >= 0.8);
  assert.ok(replySimilarity(prepared, "I can't make it this week, sorry.") < 0.3);
  assert.equal(replySimilarity("", "anything"), 0);
});

test("classifies sends as as-is or edited", () => {
  assert.equal(sentOutcome(0.95), "sent_as_is");
  assert.equal(sentOutcome(0.9), "sent_as_is");
  assert.equal(sentOutcome(0.5), "sent_edited");
});

test("suppresses a sender after three unused drafts in a row", () => {
  assert.equal(isSenderSuppressed([]), false);
  assert.equal(isSenderSuppressed(["discarded", "ignored"]), false);
  assert.equal(isSenderSuppressed(["discarded", "ignored", "discarded"]), true);
  assert.equal(isSenderSuppressed(["ignored", "ignored", "ignored", "sent_as_is"]), true);
});

test("any reply to the sender resets the count", () => {
  assert.equal(isSenderSuppressed(["manual_reply", "discarded", "discarded", "discarded"]), false);
  assert.equal(isSenderSuppressed(["discarded", "sent_edited", "discarded", "discarded"]), false);
});

test("reports the used-draft rate", () => {
  const zero = { sent_as_is: 0, sent_edited: 0, discarded: 0, ignored: 0, manual_reply: 4 };
  assert.equal(usedReplyRate(zero), null);
  assert.equal(usedReplyRate({ ...zero, sent_as_is: 2, sent_edited: 1, discarded: 1 }), 0.75);
});

test("flattens a suggestion to plain text", () => {
  assert.equal(
    suggestionText({ blocks: [{ runs: [{ text: "Hi ", styles: [] }, { text: "Sam", styles: ["bold"] }] }, { runs: [{ text: "Thanks", styles: [] }] }] }),
    "Hi Sam\nThanks",
  );
});
