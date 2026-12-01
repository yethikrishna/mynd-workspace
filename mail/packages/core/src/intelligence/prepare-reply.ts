import "server-only";

import { generateComposeText } from "../ai/provider";
import { writeWhileFeatureOn } from "../data/feature-guard";
import { savePreparedReply } from "../data/prepared-replies";
import type { ThreadInsight } from "../data/thread-insights";
import type { MailProvider } from "../mail/provider";
import type { SessionUser } from "../session-user";
import { threadFingerprint } from "./fingerprint";
import { composePromptMessages } from "./prompt-context";
import { ownerSentLast } from "./signals";

export type PrepareReplyResult =
  | { status: "prepared" }
  | {
      status: "skipped";
      reason: "gone" | "changed" | "owner_replied" | "user_draft" | "not_allowed";
    };

/**
 * Writes a reply for one conversation with Smart Compose and stores it. The
 * thread is re-read first: a newer message, an answer from the owner, or a
 * draft the owner started all mean there is nothing to prepare.
 */
export async function prepareReply({
  user,
  provider,
  insight,
  allowDraft,
  signal,
}: {
  user: Pick<SessionUser, "id">;
  provider: MailProvider;
  insight: ThreadInsight;
  allowDraft: () => Promise<boolean>;
  signal?: AbortSignal;
}): Promise<PrepareReplyResult> {
  const detail = await provider.getThread(insight.threadId);
  if (!detail) return { status: "skipped", reason: "gone" };
  if (threadFingerprint(detail) !== insight.fingerprint) {
    return { status: "skipped", reason: "changed" };
  }
  if (ownerSentLast(detail, provider.account.email)) {
    return { status: "skipped", reason: "owner_replied" };
  }
  if (detail.draftId) return { status: "skipped", reason: "user_draft" };
  if (!(await allowDraft())) return { status: "skipped", reason: "not_allowed" };

  const suggestion = await generateComposeText({
    userId: user.id,
    signal,
    context: {
      action: "draft",
      threadId: detail.id,
      subject: detail.subject,
      recipients: detail.from.email,
      draft: "",
      tone: "balanced",
      currentTime: new Date().toISOString(),
      mailboxOwner: {
        name: provider.account.displayName,
        email: provider.account.email,
      },
      messages: composePromptMessages(detail, provider.account.email),
    },
  });
  const saved = await writeWhileFeatureOn(
    user.id,
    provider.account.id,
    "prepareReplies",
    (db) =>
      savePreparedReply(
        user.id,
        provider.account.id,
        {
          threadId: detail.id,
          fingerprint: insight.fingerprint,
          senderEmail: insight.senderEmail,
          suggestion,
        },
        db,
      ),
  );
  return saved ? { status: "prepared" } : { status: "skipped", reason: "not_allowed" };
}
