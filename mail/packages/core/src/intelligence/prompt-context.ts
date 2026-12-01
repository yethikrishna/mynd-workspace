import type { ComposePromptMessage } from "../ai/compose";
import type { FocusPromptThread } from "../ai/focus";
import type { Thread, ThreadDetail } from "../mail/types";

export const MAX_FOCUS_THREADS = 20;
const MAX_FOCUS_THREAD_CHARACTERS = 4_500;
const MAX_COMPOSE_THREAD_CHARACTERS = 12_000;
const MAX_COMPOSE_THREAD_MESSAGES = 12;

export async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  task: (value: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(values.length);
  let cursor = 0;
  async function worker() {
    while (cursor < values.length) {
      const index = cursor++;
      results[index] = await task(values[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, () => worker()),
  );
  return results;
}

/**
 * Builds the Focus prompt for one thread from its last five messages. Without
 * a detail, it falls back to the list snippet.
 */
export function focusPromptThread(
  token: string,
  summary: Thread,
  detail: ThreadDetail | null,
): FocusPromptThread {
  let remaining = MAX_FOCUS_THREAD_CHARACTERS;
  const messages = (detail?.messages ?? [])
    .slice(-5)
    .map((message) => {
      const source = (message.text || message.snippet || "").trim();
      const body = source.slice(0, Math.max(0, remaining));
      remaining -= body.length;
      return {
        from: message.from.email,
        to: message.to.map((address) => address.email),
        date: message.date,
        body,
      };
    })
    .filter((message) => message.body);
  if (messages.length === 0) {
    messages.push({
      from: summary.from.email,
      to: [],
      date: summary.date,
      body: summary.snippet.slice(0, MAX_FOCUS_THREAD_CHARACTERS),
    });
  }
  return {
    threadId: token,
    subject: summary.subject,
    unread: summary.unread,
    messages,
  };
}

/**
 * Builds the Smart Compose thread context, keeping the newest messages when
 * the thread is longer than the character budget.
 */
export function composePromptMessages(
  detail: ThreadDetail | null,
  mailboxEmail: string,
): ComposePromptMessage[] {
  let remaining = MAX_COMPOSE_THREAD_CHARACTERS;
  const messages: ComposePromptMessage[] = [];
  const recent = (detail?.messages ?? [])
    .slice(-MAX_COMPOSE_THREAD_MESSAGES)
    .reverse();
  for (const message of recent) {
    const source = (message.text || message.snippet || "").trim();
    if (!source || remaining <= 0) continue;
    const body = source.slice(0, remaining);
    remaining -= body.length;
    messages.unshift({
      from: message.from,
      fromMailboxOwner:
        message.from.email.toLocaleLowerCase() ===
        mailboxEmail.toLocaleLowerCase(),
      to: message.to,
      cc: message.cc ?? [],
      sentAt: message.date,
      subject: message.subject,
      body,
      attachments: message.attachments
        .map((attachment) => attachment.filename)
        .slice(0, 8),
    });
  }
  return messages;
}
