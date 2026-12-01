import { z } from "zod";
import { AiProviderError } from "@redakt/core/ai/provider";
import { isAiFeatureEnabled } from "@redakt/core/data/ai-settings";
import { consumeBackgroundBudget } from "@redakt/core/data/background-budget";
import {
  findSessionUserById,
  listIngestTargets,
} from "@redakt/core/data/mail-intelligence";
import {
  getReplyProbabilityThreshold,
  isAiGatewayConfigured,
} from "@redakt/core/env";
import { GmailCredentialError } from "@redakt/core/gmail/reauthorization";
import { listPreparedReplyStates } from "@redakt/core/data/prepared-replies";
import { listSuppressedSenders } from "@redakt/core/data/reply-outcomes";
import { ingestMailbox } from "@redakt/core/intelligence/ingest";
import { planReply } from "@redakt/core/intelligence/reply-policy";
import { getMailProvider } from "@redakt/core/mail/provider-factory";
import { defineJob, PermanentJobError } from "./job.ts";

/** Users without a session this recent are left alone: no AI spend. */
const ACTIVE_WITHIN_MS = 14 * 24 * 60 * 60 * 1000;

export const mailSweep = defineJob({
  name: "mail.sweep",
  description: "Queues an update for every mailbox that keeps Focus ready.",
  data: z.strictObject({}),
  policy: "exclusive",
  retryLimit: 2,
  retryDelaySeconds: 60,
  retryDelayMaxSeconds: 5 * 60,
  timeoutSeconds: 5 * 60,
  concurrency: 1,
  schedule: { cron: "*/15 * * * *", data: {} },
  enqueueable: true,
  async run(_data, { enqueue, log }) {
    if (!isAiGatewayConfigured()) {
      log.warn("AI gateway is not configured; skipping");
      return { mailboxes: 0, skipped: "ai_not_configured" };
    }
    const targets = await listIngestTargets(
      new Date(Date.now() - ACTIVE_WITHIN_MS),
    );
    let queued = 0;
    for (const target of targets) {
      const { id } = await enqueue("mail.ingest", target);
      if (id) queued += 1;
    }
    return { mailboxes: targets.length, queued };
  },
});

export const mailIngest = defineJob({
  name: "mail.ingest",
  description: "Brings one mailbox's Focus result and insights up to date.",
  data: z.strictObject({
    userId: z.string().min(1),
    accountId: z.string().min(1),
  }),
  // One queued and one running update per mailbox: bursts collapse.
  policy: "stately",
  singletonKey: (data) => `${data.userId}:${data.accountId}`,
  retryLimit: 3,
  retryDelaySeconds: 30,
  retryDelayMaxSeconds: 10 * 60,
  timeoutSeconds: 3 * 60,
  concurrency: 4,
  enqueueable: true,
  async run({ userId, accountId }, { enqueue, signal }) {
    const user = await findSessionUserById(userId);
    if (!user) return { status: "skipped", reason: "user_removed" };
    if (!(await isAiFeatureEnabled(user, "focus"))) {
      return { status: "skipped", reason: "focus_off" };
    }

    let provider;
    try {
      provider = await getMailProvider(user, accountId, {
        markReauthorization: false,
      });
    } catch (error) {
      // getMailProvider already marked the account for reconnection.
      if (error instanceof GmailCredentialError) {
        return { status: "skipped", reason: "reauthorize" };
      }
      if (error instanceof Error && /not found/i.test(error.message)) {
        return { status: "skipped", reason: "account_removed" };
      }
      throw error;
    }
    if (provider.account.status !== "connected") {
      return { status: "skipped", reason: provider.account.status };
    }

    try {
      const outcome = await ingestMailbox({
        user,
        provider,
        allowClassify: () => consumeBackgroundBudget(user.id, "classify"),
        signal,
      });
      if (outcome.status === "not_allowed") {
        return { status: "skipped", reason: "daily_budget" };
      }
      let drafts = 0;
      if (await isAiFeatureEnabled(user, "prepareReplies")) {
        const [existing, suppressed] = await Promise.all([
          listPreparedReplyStates(user.id, accountId),
          listSuppressedSenders(user.id),
        ]);
        for (const insight of outcome.insights) {
          const plan = planReply({
            replyProbability: insight.replyProbability,
            fingerprint: insight.fingerprint,
            existing: existing.get(insight.threadId),
            suppressed: suppressed.has(insight.senderEmail),
            threshold: getReplyProbabilityThreshold(),
          });
          if (!plan.draft) continue;
          await enqueue("reply.draft", {
            userId: user.id,
            accountId,
            threadId: insight.threadId,
          });
          drafts += 1;
        }
      }
      return {
        status: "updated",
        conversations: outcome.result.total,
        classified: outcome.classified,
        drafts,
      };
    } catch (error) {
      if (error instanceof AiProviderError && error.kind === "configuration") {
        throw new PermanentJobError(error.message, { cause: error });
      }
      throw error;
    }
  },
});
