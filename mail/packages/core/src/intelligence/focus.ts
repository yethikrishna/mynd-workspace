import "server-only";

import {
  FOCUS_REFINEMENT_THRESHOLD,
  type FocusClassification,
  type FocusItem,
  type FocusPromptThread,
} from "../ai/focus";
import { classifyFocusThreads } from "../ai/provider";
import type { MailProvider } from "../mail/provider";
import type { Thread } from "../mail/types";
import {
  focusPromptThread,
  mapWithConcurrency,
  MAX_FOCUS_THREADS,
} from "./prompt-context";

/** Lists the newest inbox threads that Focus classifies. */
export async function listFocusCandidates(provider: MailProvider) {
  const page = await provider.listThreads("inbox", {
    limit: MAX_FOCUS_THREADS,
    offset: 0,
    ...(provider.account.capabilities.includes("sort")
      ? { sort: "date" as const, order: "desc" as const }
      : {}),
  });
  return page.threads.slice(0, MAX_FOCUS_THREADS);
}

async function refineUncertainClassifications({
  userId,
  mailbox,
  provider,
  summaries,
  tokens,
  initial,
  signal,
}: {
  userId: string;
  mailbox: string;
  provider: MailProvider;
  summaries: Thread[];
  tokens: Map<string, string>;
  initial: FocusClassification[];
  signal?: AbortSignal;
}) {
  const uncertain = initial.filter(
    (classification) =>
      classification.confidence < FOCUS_REFINEMENT_THRESHOLD,
  );
  if (uncertain.length === 0) return initial;

  const summaryByToken = new Map<string, Thread>();
  for (const summary of summaries) {
    const token = tokens.get(summary.id);
    if (token) summaryByToken.set(token, summary);
  }
  const detailedThreads = await mapWithConcurrency(
    uncertain,
    4,
    async (classification) => {
      const summary = summaryByToken.get(classification.threadId);
      if (!summary) return null;
      const detail = await provider.getThread(summary.id).catch(() => null);
      return focusPromptThread(classification.threadId, summary, detail);
    },
  );
  const available = detailedThreads.filter(
    (thread): thread is FocusPromptThread => thread !== null,
  );
  if (available.length === 0) return initial;

  try {
    const refined = await classifyFocusThreads({
      userId,
      mailbox,
      threads: available,
      phase: "detail",
      signal,
    });
    const refinedByThread = new Map(
      refined.map((classification) => [classification.threadId, classification]),
    );
    return initial.map(
      (classification) =>
        refinedByThread.get(classification.threadId) ?? classification,
    );
  } catch {
    return initial;
  }
}

/**
 * Classifies threads for Focus: one pass over list summaries, then a second
 * pass with full messages for threads below the refinement threshold.
 * Thread IDs are replaced by short tokens so the model never sees them.
 */
export async function analyzeFocusThreads({
  userId,
  provider,
  summaries,
  signal,
}: {
  userId: string;
  provider: MailProvider;
  summaries: Thread[];
  signal?: AbortSignal;
}): Promise<FocusItem[]> {
  const tokenToThread = new Map<string, Thread>();
  const threadToToken = new Map<string, string>();
  const promptThreads = summaries.map((thread, index) => {
    const token = `t${index + 1}`;
    tokenToThread.set(token, thread);
    threadToToken.set(thread.id, token);
    return focusPromptThread(token, thread, null);
  });
  const initial = await classifyFocusThreads({
    userId,
    mailbox: provider.account.email,
    threads: promptThreads,
    phase: "summary",
    signal,
  });
  const classifications = await refineUncertainClassifications({
    userId,
    mailbox: provider.account.email,
    provider,
    summaries,
    tokens: threadToToken,
    initial,
    signal,
  });
  return classifications.flatMap((classification) => {
    const thread = tokenToThread.get(classification.threadId);
    return thread ? [{ ...classification, thread } satisfies FocusItem] : [];
  });
}
