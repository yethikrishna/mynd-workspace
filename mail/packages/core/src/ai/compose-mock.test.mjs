import assert from "node:assert/strict";
import test from "node:test";
import { composeSuggestionText, isComposeSuggestion } from "./compose.ts";
import { createMockComposeSuggestion } from "./compose-mock.ts";

const input = {
  accountId: "demo",
  action: "proofread",
  subject: "",
  recipients: "",
  draft: "thanks for the update",
  tone: "balanced",
};

test("returns a valid deterministic suggestion for every Smart Compose action", () => {
  for (const action of [
    "complete",
    "draft",
    "improve",
    "shorten",
    "expand",
    "proofread",
  ]) {
    const result = createMockComposeSuggestion({ ...input, action });
    assert.equal(isComposeSuggestion(result), true);
    assert.ok(composeSuggestionText(result).trim());
  }
});

test("proofreads the supplied target without contacting a provider", () => {
  assert.equal(
    composeSuggestionText(createMockComposeSuggestion(input)),
    "Thanks for the update.",
  );
});
