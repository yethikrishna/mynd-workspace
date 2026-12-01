import "server-only";

import { isAiFeatureEnabled } from "../data/ai-settings";
import {
  getPreparedReply,
  isOfferable,
  setPreparedReplyStatus,
} from "../data/prepared-replies";
import { recordReplyOutcome } from "../data/reply-outcomes";
import { getThreadInsights } from "../data/thread-insights";
import { REDAKT_FOOTER_TEXT } from "../mail/composer-footer";
import type { SessionUser } from "../session-user";
import { replySimilarity, sentOutcome, suggestionText } from "./reply-feedback";

function authoredText(text: string) {
  const footer = text.lastIndexOf(REDAKT_FOOTER_TEXT);
  return footer >= 0 ? text.slice(0, footer) : text;
}

/**
 * Records a sent reply. It counts only when it went back to the person who
 * wrote in, so a forward is not a reply. A prepared reply that was put in the
 * composer is scored by how much was kept; otherwise the send is a reply
 * written by hand, which lifts suppression for that sender.
 */
export async function recordReplySent(
  user: Pick<SessionUser, "id">,
  accountId: string,
  threadId: string,
  sentText: string,
  recipients: readonly string[],
) {
  if (!(await isAiFeatureEnabled(user, "prepareReplies"))) return;
  const to = new Set(recipients.map((email) => email.trim().toLowerCase()));
  const prepared = await getPreparedReply(user.id, accountId, threadId);
  if (prepared?.status === "inserted" && to.has(prepared.senderEmail)) {
    const similarity = replySimilarity(
      suggestionText(prepared.suggestion),
      authoredText(sentText),
    );
    await setPreparedReplyStatus(user.id, accountId, threadId, "used", ["inserted"]);
    await recordReplyOutcome({
      userId: user.id,
      accountId,
      threadId,
      senderEmail: prepared.senderEmail,
      outcome: sentOutcome(similarity),
      similarity,
    });
    return;
  }
  const insight = (await getThreadInsights(user.id, accountId, [threadId])).get(threadId);
  if (!insight || !to.has(insight.senderEmail)) return;
  await recordReplyOutcome({
    userId: user.id,
    accountId,
    threadId,
    senderEmail: insight.senderEmail,
    outcome: "manual_reply",
  });
}

/** Records that the composer filled in the prepared reply. */
export async function recordReplyInserted(
  user: Pick<SessionUser, "id">,
  accountId: string,
  threadId: string,
) {
  await setPreparedReplyStatus(user.id, accountId, threadId, "inserted", ["ready"]);
}

/** Records that the owner removed a prepared reply. */
export async function recordReplyDismissed(
  user: Pick<SessionUser, "id">,
  accountId: string,
  threadId: string,
) {
  const prepared = await getPreparedReply(user.id, accountId, threadId);
  if (!prepared || !isOfferable(prepared.status)) return;
  await setPreparedReplyStatus(user.id, accountId, threadId, "dismissed", [
    "ready",
    "inserted",
  ]);
  await recordReplyOutcome({
    userId: user.id,
    accountId,
    threadId,
    senderEmail: prepared.senderEmail,
    outcome: "discarded",
  });
}
