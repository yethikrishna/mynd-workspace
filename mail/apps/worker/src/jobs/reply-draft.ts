import { z } from "zod";
import { AiProviderError } from "@redakt/core/ai/provider";
import { isAiFeatureEnabled } from "@redakt/core/data/ai-settings";
import { consumeBackgroundBudget } from "@redakt/core/data/background-budget";
import { findSessionUserById } from "@redakt/core/data/mail-intelligence";
import { listPreparedReplyStates } from "@redakt/core/data/prepared-replies";
import { listSuppressedSenders } from "@redakt/core/data/reply-outcomes";
import { getReplyProbabilityThreshold } from "@redakt/core/env";
import { getThreadInsights } from "@redakt/core/data/thread-insights";
import { GmailCredentialError } from "@redakt/core/gmail/reauthorization";
import { prepareReply } from "@redakt/core/intelligence/prepare-reply";
import { planReply } from "@redakt/core/intelligence/reply-policy";
import { getMailProvider } from "@redakt/core/mail/provider-factory";
import { defineJob, PermanentJobError } from "./job.ts";

export const replyDraft = defineJob({
  name: "reply.draft",
  description: "Writes a reply for one conversation before the user opens it.",
  data: z.strictObject({
    userId: z.string().min(1),
    accountId: z.string().min(1),
    threadId: z.string().min(1),
  }),
  policy: "stately",
  singletonKey: (data) => `${data.userId}:${data.accountId}:${data.threadId}`,
  retryLimit: 2,
  retryDelaySeconds: 60,
  retryDelayMaxSeconds: 10 * 60,
  timeoutSeconds: 2 * 60,
  concurrency: 2,
  enqueueable: true,
  async run({ userId, accountId, threadId }, { signal }) {
    const user = await findSessionUserById(userId);
    if (!user) return { status: "skipped", reason: "user_removed" };
    if (!(await isAiFeatureEnabled(user, "prepareReplies"))) {
      return { status: "skipped", reason: "setting_off" };
    }
    const insight = (await getThreadInsights(userId, accountId, [threadId])).get(
      threadId,
    );
    if (!insight) return { status: "skipped", reason: "no_insight" };
    // Decide again: the queue may hold a job from before the state changed.
    const existing = (await listPreparedReplyStates(userId, accountId)).get(
      threadId,
    );
    const plan = planReply({
      replyProbability: insight.replyProbability,
      fingerprint: insight.fingerprint,
      existing,
      suppressed: (await listSuppressedSenders(userId)).has(insight.senderEmail),
      threshold: getReplyProbabilityThreshold(),
    });
    if (!plan.draft) return { status: "skipped", reason: plan.reason };

    let provider;
    try {
      provider = await getMailProvider(user, accountId, {
        markReauthorization: false,
      });
    } catch (error) {
      if (error instanceof GmailCredentialError) {
        return { status: "skipped", reason: "reauthorize" };
      }
      throw error;
    }
    try {
      return await prepareReply({
        user,
        provider,
        insight,
        allowDraft: () => consumeBackgroundBudget(userId, "draft"),
        signal,
      });
    } catch (error) {
      if (error instanceof AiProviderError && error.kind === "configuration") {
        throw new PermanentJobError(error.message, { cause: error });
      }
      throw error;
    }
  },
});
