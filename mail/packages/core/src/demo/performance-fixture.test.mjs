import assert from "node:assert/strict";
import test from "node:test";
import { expandedDemoMailbox } from "./performance-fixture.ts";

const thread = {
  id: "thread-1",
  folder: "inbox",
  subject: "Mailbox performance",
  from: { name: "Ada", email: "ada@example.com" },
  snippet: "A compact summary",
  date: "2026-09-03T12:00:00.000Z",
  unread: false,
  messageCount: 1,
  messages: [
    {
      id: "message-1",
      from: { name: "Ada", email: "ada@example.com" },
      to: [{ name: "Redakt", email: "mail@example.com" }],
      date: "2026-09-03T12:00:00.000Z",
      subject: "Mailbox performance",
      text: "A compact summary",
      attachments: [],
    },
  ],
};

test("builds a bounded large demo mailbox with stable unique thread IDs", () => {
  const mailbox = expandedDemoMailbox([thread], "10000");
  assert.equal(mailbox.length, 10_000);
  assert.equal(new Set(mailbox.map((item) => item.id)).size, 10_000);
  assert.equal(mailbox[0].id, "thread-1");
  assert.equal(mailbox.at(-1).id, "perf_9999_thread-1");
});

test("ignores invalid and smaller demo mailbox sizes", () => {
  assert.equal(expandedDemoMailbox([thread], "nope").length, 1);
  assert.equal(expandedDemoMailbox([thread], "0").length, 1);
});
