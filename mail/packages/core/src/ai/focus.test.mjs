import assert from "node:assert/strict";
import test from "node:test";
import {
  createFocusQuestions,
  focusCategoryReasons,
  normalizeFocusAnswers,
} from "./focus.ts";

const threads = [
  {
    threadId: "t1",
    subject: "Launch approval",
    unread: true,
    messages: [
      {
        from: "sender@example.com",
        to: ["owner@example.com"],
        date: "2026-09-20T12:00:00.000Z",
        body: "Can you approve this today?",
      },
    ],
  },
];

test("asks a category and a reply question for each conversation", () => {
  const questions = createFocusQuestions(threads);
  assert.deepEqual(Object.keys(questions), ["t1", "t1_reply"]);
  assert.equal(questions.t1_reply.type, "boolean");
  assert.match(questions.t1_reply.instructions, /threadId is t1/);
  assert.equal(questions.t1.type, "choice");
  assert.match(questions.t1.instructions, /threadId is t1/);
  assert.deepEqual(Object.keys(questions.t1.criteria), [
    "needs_reply",
    "deadline",
    "waiting",
    "informational",
    "low_priority",
  ]);
});

test("maps Jev choices and selected probabilities to Focus items", () => {
  assert.deepEqual(
    normalizeFocusAnswers(
      {
        t1: {
          type: "choice",
          choice: "deadline",
          probabilities: {
            needs_reply: 0.25,
            deadline: 0.7,
            waiting: 0.02,
            informational: 0.02,
            low_priority: 0.01,
          },
        },
        t1_reply: { type: "boolean", probability: 0.82 },
      },
      ["t1"],
    ),
    [
      {
        threadId: "t1",
        category: "deadline",
        reason: focusCategoryReasons.deadline,
        confidence: 0.7,
        replyProbability: 0.82,
      },
    ],
  );
});

test("uses a conservative fallback when an answer is missing or invalid", () => {
  const [missing, invalid] = normalizeFocusAnswers(
    {
      t2: {
        type: "choice",
        choice: "invented",
        probabilities: { informational: 4 },
      },
      t2_reply: { type: "boolean", probability: Number.NaN },
    },
    ["t1", "t2"],
  );
  assert.deepEqual(missing, {
    threadId: "t1",
    category: "informational",
    reason: focusCategoryReasons.informational,
    confidence: 0.5,
    replyProbability: null,
  });
  assert.deepEqual(invalid, {
    threadId: "t2",
    category: "informational",
    reason: focusCategoryReasons.informational,
    confidence: 1,
    replyProbability: null,
  });
});
