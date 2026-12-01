import { z } from "zod";
import {
  findStoredMailAccount,
  listMailAccountsNeedingSubscription,
} from "@redakt/core/data/mail-accounts";
import { getGooglePubSubConfig } from "@redakt/core/env";
import { GmailCredentialError } from "@redakt/core/gmail/reauthorization";
import { ensureGmailSubscription } from "@redakt/core/gmail/sync";
import { isGmailReauthorizationError } from "@redakt/core/gmail/sync-core";
import { defineJob } from "./job.ts";

// Gmail watches expire after 7 days. Renew anything expiring within 36 hours,
// checked every 6 hours, so one missed sweep never lets a watch lapse.
const RENEW_BEFORE_MS = 36 * 60 * 60 * 1000;

export const gmailWatchSweep = defineJob({
  name: "gmail.watch-sweep",
  description: "Finds Gmail accounts whose push watch expires soon.",
  data: z.strictObject({}),
  policy: "exclusive",
  retryLimit: 3,
  retryDelaySeconds: 60,
  retryDelayMaxSeconds: 15 * 60,
  timeoutSeconds: 5 * 60,
  concurrency: 1,
  schedule: { cron: "17 */6 * * *", data: {} },
  enqueueable: true,
  async run(_data, { enqueue, log }) {
    if (!getGooglePubSubConfig()) {
      log.info("gmail push is not configured; skipping");
      return { accounts: 0, skipped: "pubsub_not_configured" };
    }
    const accounts = await listMailAccountsNeedingSubscription(
      new Date(Date.now() + RENEW_BEFORE_MS),
    );
    let queued = 0;
    for (const account of accounts) {
      const { id } = await enqueue("gmail.watch-renew", {
        mailAccountId: account.id,
        userId: account.userId,
      });
      if (id) queued += 1;
    }
    return { accounts: accounts.length, queued };
  },
});

export const gmailWatchRenew = defineJob({
  name: "gmail.watch-renew",
  description: "Renews the Gmail push watch for one account.",
  data: z.strictObject({
    mailAccountId: z.string().min(1),
    userId: z.string().min(1),
  }),
  policy: "stately",
  singletonKey: (data) => data.mailAccountId,
  retryLimit: 5,
  retryDelaySeconds: 30,
  retryDelayMaxSeconds: 60 * 60,
  timeoutSeconds: 2 * 60,
  concurrency: 4,
  enqueueable: true,
  async run({ mailAccountId, userId }) {
    const account = await findStoredMailAccount(userId, mailAccountId);
    if (!account || account.connector !== "gmail") {
      return { status: "skipped", reason: "account_removed" };
    }
    if (account.status !== "connected") {
      return { status: "skipped", reason: account.status };
    }
    try {
      const renewed = await ensureGmailSubscription({ id: userId }, mailAccountId);
      return {
        status: "renewed",
        expiresAt: renewed?.subscriptionExpiresAt?.toISOString() ?? null,
      };
    } catch (error) {
      // ensureGmailSubscription already marked the account for reconnection.
      // Retrying cannot help until the user reconnects Google.
      if (
        error instanceof GmailCredentialError ||
        isGmailReauthorizationError(error)
      ) {
        return { status: "skipped", reason: "reauthorize" };
      }
      throw error;
    }
  },
});
