import assert from "node:assert/strict";
import test from "node:test";
import {
  collectRecipientSuggestions,
  filterRecipientSuggestions,
} from "./recipients.ts";

test("collects unique mailbox correspondents without exposing the current address", () => {
  const suggestions = collectRecipientSuggestions(
    [
      { name: "", email: "MIRA@example.com" },
      { name: "Mira Chen", email: "mira@example.com" },
      { name: "Ada", email: "ada@example.com" },
      { name: "Broken", email: "not-an-email" },
      { name: "Jordan Vale", email: "jordan@example.com" },
    ],
    "ada@example.com",
  );

  assert.deepEqual(suggestions, [
    { name: "Mira Chen", email: "MIRA@example.com" },
    { name: "Jordan Vale", email: "jordan@example.com" },
  ]);
});

test("filters selected addresses and ranks email prefixes before other matches", () => {
  const suggestions = [
    { name: "Mira Chen", email: "hello@mirage.test" },
    { name: "Miriam Stone", email: "stone@example.com" },
    { name: "Team", email: "mira@example.com" },
  ];

  assert.deepEqual(
    filterRecipientSuggestions(suggestions, "mir", ["mira@example.com"]),
    [
      { name: "Mira Chen", email: "hello@mirage.test" },
      { name: "Miriam Stone", email: "stone@example.com" },
    ],
  );
});
