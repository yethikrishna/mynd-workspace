import "server-only";

import { focusCategoryReasons, type FocusItem, type FocusResult } from "../ai/focus";
import { writeWhileFeatureOn } from "../data/feature-guard";
import { saveFocusSnapshot } from "../data/focus-snapshots";
import {
  getThreadInsights,
  saveThreadInsights,
  type ThreadInsight,
} from "../data/thread-insights";
import type { MailProvider } from "../mail/provider";
import type { SessionUser } from "../session-user";
import { needsUnderstanding, threadFingerprint } from "./fingerprint";
import { analyzeFocusThreads, listFocusCandidates } from "./focus";
import { isAutomatedSender } from "./signals";

export type IngestResult =
  | {
      status: "ok";
      result: FocusResult;
      /** Conversations sent to AI in this run. */
      classified: number;
      insights: ThreadInsight[];
    }
  /** AI was needed, and allowClassify said no. */
  | { status: "not_allowed" };

/**
 * Brings a mailbox's Focus result up to date. Only conversations that are
 * new, changed, or a day old go to AI; the rest reuse their stored insight.
 *
 * `allowClassify` runs only when AI is needed. It applies the caller's
 * limit: the in-app rate limit or the worker's daily background budget.
 */
export async function ingestMailbox({
  user,
  provider,
  allowClassify,
  signal,
  now = new Date(),
}: {
  user: Pick<SessionUser, "id">;
  provider: MailProvider;
  allowClassify: () => Promise<boolean>;
  signal?: AbortSignal;
  now?: Date;
}): Promise<IngestResult> {
  const accountId = provider.account.id;
  const inbox = await listFocusCandidates(provider);
  const stored = await getThreadInsights(
    user.id,
    accountId,
    inbox.map((thread) => thread.id),
  );
  const changed = inbox.filter((thread) =>
    needsUnderstanding(thread, stored.get(thread.id), now.getTime()),
  );

  const fresh: ThreadInsight[] = [];
  if (changed.length > 0) {
    if (!(await allowClassify())) return { status: "not_allowed" };
    const items = await analyzeFocusThreads({
      userId: user.id,
      provider,
      summaries: changed,
      signal,
    });
    for (const item of items) {
      fresh.push({
        threadId: item.thread.id,
        fingerprint: threadFingerprint(item.thread),
        category: item.category,
        confidence: item.confidence,
        // Nobody replies to a no-reply address, whatever the model thinks.
        replyProbability: isAutomatedSender(item.thread.from.email)
          ? 0
          : item.replyProbability,
        senderEmail: item.thread.from.email.toLowerCase(),
        analyzedAt: now,
      });
    }
  }

  const unchangedIds = inbox
    .filter((thread) => !changed.includes(thread))
    .map((thread) => thread.id);

  const insights = new Map(stored);
  for (const insight of fresh) insights.set(insight.threadId, insight);
  const items = inbox.flatMap((thread): FocusItem[] => {
    const insight = insights.get(thread.id);
    return insight
      ? [
          {
            threadId: thread.id,
            category: insight.category,
            reason: focusCategoryReasons[insight.category],
            confidence: insight.confidence,
            replyProbability: insight.replyProbability,
            thread,
          },
        ]
      : [];
  });
  const result = { items, analyzedAt: now.toISOString(), total: items.length };
  // Focus may have been turned off while AI was working: then nothing is kept.
  await writeWhileFeatureOn(user.id, accountId, "focus", async (db) => {
    await saveThreadInsights(user.id, accountId, fresh, unchangedIds, db);
    await saveFocusSnapshot(user, accountId, result, db);
  });
  return {
    status: "ok",
    result,
    classified: changed.length,
    insights: inbox.flatMap((thread) => insights.get(thread.id) ?? []),
  };
}
