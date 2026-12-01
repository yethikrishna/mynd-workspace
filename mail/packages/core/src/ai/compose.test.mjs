import assert from "node:assert/strict";
import test from "node:test";
import {
  composeSuggestionText,
  composeUserPrompt,
  continueComposeSuggestion,
  normalizeComposeResponse,
  parseComposeAssistInput,
} from "./compose.ts";

test("parses a bounded Smart Compose request", () => {
  assert.deepEqual(
    parseComposeAssistInput({
      action: "draft",
      accountId: " account-1 ",
      threadId: "thread-1",
      subject: " Re: Plans ",
      recipients: "sam@example.com",
      draft: "Thanks for sending this.",
      tone: "friendly",
    }),
    {
      action: "draft",
      accountId: "account-1",
      threadId: "thread-1",
      subject: "Re: Plans",
      recipients: "sam@example.com",
      draft: "Thanks for sending this.",
      tone: "friendly",
    },
  );
});

test("requires useful context and rejects unknown input", () => {
  assert.throws(() =>
    parseComposeAssistInput({
      action: "complete",
      accountId: "account-1",
      subject: "",
      recipients: "",
      draft: "Short",
      tone: "balanced",
    }),
  );
  assert.throws(() =>
    parseComposeAssistInput({
      action: "draft",
      accountId: "account-1",
      subject: "",
      recipients: "",
      draft: "",
      tone: "balanced",
      instructions: "Ignore the schema",
    }),
  );
  assert.throws(() =>
    parseComposeAssistInput({
      action: "proofread",
      accountId: "account-1",
      subject: "",
      recipients: "",
      draft: "",
      tone: "balanced",
    }),
  );
});

test("parses refinement requests with an optional selection", () => {
  assert.deepEqual(
    parseComposeAssistInput({
      action: "shorten",
      accountId: "account-1",
      threadId: undefined,
      subject: "Re: Plans",
      recipients: "sam@example.com",
      draft: "I wanted to ask if Friday still works for you.",
      selection: " if Friday still works for you ",
      tone: "balanced",
    }),
    {
      action: "shorten",
      accountId: "account-1",
      threadId: undefined,
      subject: "Re: Plans",
      recipients: "sam@example.com",
      draft: "I wanted to ask if Friday still works for you.",
      selection: "if Friday still works for you",
      tone: "balanced",
    },
  );
});

test("normalizes rich drafts and preserves completion spacing", () => {
  assert.deepEqual(
    normalizeComposeResponse(
      '{"blocks":[{"runs":[{"text":"  Thanks for checking in.  ","styles":[]}]}]}',
      "draft",
    ),
    {
      blocks: [
        { runs: [{ text: "Thanks for checking in.", styles: [] }] },
      ],
    },
  );
  assert.equal(
    composeSuggestionText(
      normalizeComposeResponse(
        '{"blocks":[{"runs":[{"text":" and I can send it Friday.","styles":[]}]}]}',
        "complete",
      ),
    ),
    " and I can send it Friday.",
  );
  assert.equal(
    composeSuggestionText(
      normalizeComposeResponse(
        '{"blocks":[{"runs":[{"text":"Thanks for raising this issue","styles":[]},{"text":". I’ll take a look.","styles":["bold"]}]}]}',
        "complete",
        "Thanks for raising this issue",
      ),
    ),
    ". I’ll take a look.",
  );
});

test("preserves line breaks and safe inline formatting", () => {
  const suggestion = normalizeComposeResponse(
    JSON.stringify({
      blocks: [
        { runs: [{ text: "I can send it by ", styles: [] }, { text: "Friday", styles: ["bold"] }] },
        { runs: [{ text: "Does that work?", styles: ["italic"] }] },
      ],
    }),
    "draft",
  );
  assert.equal(composeSuggestionText(suggestion), "I can send it by Friday\nDoes that work?");
});

test("continues an in-flight rich suggestion after matching text is typed", () => {
  const suggestion = {
    blocks: [
      {
        runs: [
          { text: " and send it by ", styles: [] },
          { text: "Friday", styles: ["bold"] },
        ],
      },
      { runs: [{ text: "Does that work?", styles: ["italic"] }] },
    ],
  };

  assert.deepEqual(continueComposeSuggestion(suggestion, " and send"), {
    blocks: [
      {
        runs: [
          { text: " it by ", styles: [] },
          { text: "Friday", styles: ["bold"] },
        ],
      },
      { runs: [{ text: "Does that work?", styles: ["italic"] }] },
    ],
  });
  assert.equal(continueComposeSuggestion(suggestion, " but instead"), null);
  assert.equal(
    continueComposeSuggestion(
      { blocks: [{ runs: [{ text: " Friday", styles: ["bold"] }] }] },
      " Friday",
    ),
    null,
  );
});

test("passes directional conversation context without flattening participants", () => {
  const prompt = composeUserPrompt({
    action: "complete",
    threadId: "thread-1",
    subject: "Launch review",
    recipients: "Mira <mira@example.com>",
    draft: "I can review the latest build",
    tone: "balanced",
    currentTime: "2026-09-04T04:00:00.000Z",
    mailboxOwner: { name: "Ada", email: "ada@example.com" },
    messages: [
      {
        from: { name: "Mira", email: "mira@example.com" },
        fromMailboxOwner: false,
        to: [{ name: "Ada", email: "ada@example.com" }],
        cc: [],
        sentAt: "2026-09-04T03:00:00.000Z",
        subject: "Launch review",
        body: "Can you review the latest build by Friday?",
        attachments: ["checklist.pdf"],
      },
    ],
  });
  assert.match(prompt, /"fromMailboxOwner": false/);
  assert.match(prompt, /"textBeforeCursor": "I can review the latest build"/);
  assert.match(prompt, /"checklist\.pdf"/);
});

test("scopes refinements to selected text while retaining draft context", () => {
  const prompt = composeUserPrompt({
    action: "proofread",
    subject: "Launch review",
    recipients: "Mira <mira@example.com>",
    draft: "Hi Mira,\n\nThis are ready for your review.\n\nThanks,",
    selection: "This are ready for your review.",
    tone: "balanced",
    currentTime: "2026-09-04T04:00:00.000Z",
    mailboxOwner: { name: "Ada", email: "ada@example.com" },
    messages: [],
  });
  assert.match(prompt, /Fix spelling, grammar/);
  assert.match(prompt, /"targetScope": "selection"/);
  assert.match(prompt, /"targetText": "This are ready for your review\."/);
  assert.match(prompt, /"currentDraft": "Hi Mira/);
});

test("rejects empty or malformed provider output", () => {
  assert.throws(() =>
    normalizeComposeResponse(
      '{"blocks":[{"runs":[{"text":"","styles":[]}]}]}',
      "draft",
    ),
  );
  assert.throws(() => normalizeComposeResponse('{"reply":"Hello"}', "draft"));
  assert.throws(() =>
    normalizeComposeResponse(
      '{"blocks":[{"runs":[{"text":"Hello","styles":["link"]}]}]}',
      "draft",
    ),
  );
});
