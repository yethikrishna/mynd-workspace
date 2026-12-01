import assert from "node:assert/strict";
import test from "node:test";
import {
  composePromptMessages,
  focusPromptThread,
  mapWithConcurrency,
} from "./prompt-context.ts";

const owner = { name: "Owner", email: "owner@example.com" };
const sender = { name: "Sender", email: "sender@example.com" };

const summary = {
  id: "thread-1",
  folder: "inbox",
  subject: "Launch approval",
  from: sender,
  snippet: "Can you approve this today?",
  date: "2026-09-20T12:00:00.000Z",
  unread: true,
  messageCount: 1,
};

function message(id, from, text, attachments = []) {
  return {
    id,
    threadId: "thread-1",
    from,
    to: [from === owner ? sender : owner],
    date: `2026-09-2${id}T12:00:00.000Z`,
    subject: "Launch approval",
    snippet: text.slice(0, 20),
    text,
    attachments,
  };
}

test("maps values in order without exceeding the concurrency limit", async () => {
  let active = 0;
  let peak = 0;
  const results = await mapWithConcurrency([30, 10, 20, 0], 2, async (value, index) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, value));
    active -= 1;
    return `${index}:${value}`;
  });

  assert.deepEqual(results, ["0:30", "1:10", "2:20", "3:0"]);
  assert.equal(peak, 2);
});

test("falls back to the list snippet when Focus has no thread detail", () => {
  assert.deepEqual(focusPromptThread("t1", summary, null), {
    threadId: "t1",
    subject: "Launch approval",
    unread: true,
    messages: [
      {
        from: "sender@example.com",
        to: [],
        date: "2026-09-20T12:00:00.000Z",
        body: "Can you approve this today?",
      },
    ],
  });
});

test("keeps the last five Focus messages within the character budget", () => {
  const detail = {
    ...summary,
    messages: [1, 2, 3, 4, 5, 6].map((id) =>
      message(String(id), sender, `${id}`.repeat(2_000)),
    ),
  };
  const prompt = focusPromptThread("t1", summary, detail);

  assert.equal(prompt.messages.length, 3);
  assert.equal(prompt.messages[0].body, "2".repeat(2_000));
  assert.equal(prompt.messages[2].body, "4".repeat(500));
  assert.equal(
    prompt.messages.reduce((total, entry) => total + entry.body.length, 0),
    4_500,
  );
});

test("keeps the newest compose messages and marks the mailbox owner", () => {
  const detail = {
    ...summary,
    messages: [
      message("1", sender, "a".repeat(8_000)),
      message("2", { ...owner, email: "OWNER@example.com" }, "b".repeat(6_000)),
      message("3", sender, "c".repeat(5_000), [
        { id: "file", filename: "plan.pdf", mimeType: "application/pdf", size: 1 },
      ]),
    ],
  };
  const messages = composePromptMessages(detail, "owner@example.com");

  assert.deepEqual(
    messages.map((entry) => [entry.body[0], entry.body.length, entry.fromMailboxOwner]),
    [
      ["a", 1_000, false],
      ["b", 6_000, true],
      ["c", 5_000, false],
    ],
  );
  assert.deepEqual(messages[2].attachments, ["plan.pdf"]);
  assert.deepEqual(messages[2].cc, []);
});

test("returns no compose messages without a thread", () => {
  assert.deepEqual(composePromptMessages(null, "owner@example.com"), []);
});
