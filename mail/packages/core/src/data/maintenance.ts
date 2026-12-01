import "server-only";

import { randomUUID } from "node:crypto";
import { lt } from "drizzle-orm";
import { getDb } from "../db";
import { preparedReplies, replyOutcomes, threadInsights } from "../db/schema";

/** Insights for conversations not seen in the inbox this long are deleted. */
export const INSIGHT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Reply outcomes older than this are deleted. */
export const OUTCOME_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * Applies the retention limits the privacy policy promises. Prepared replies
 * that expired unused count as ignored before they are deleted, so
 * suppression learns from them.
 */
export async function runRetention(now = new Date()) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const expired = await tx
      .delete(preparedReplies)
      .where(lt(preparedReplies.expiresAt, now))
      .returning({
        userId: preparedReplies.userId,
        accountId: preparedReplies.accountId,
        threadId: preparedReplies.threadId,
        senderEmail: preparedReplies.senderEmail,
        status: preparedReplies.status,
      });
    const ignored = expired.filter((row) =>
      ["ready", "inserted"].includes(row.status),
    );
    if (ignored.length > 0) {
      await tx.insert(replyOutcomes).values(
        ignored.map((row) => ({
          id: randomUUID(),
          userId: row.userId,
          accountId: row.accountId,
          threadId: row.threadId,
          senderEmail: row.senderEmail,
          outcome: "ignored",
          createdAt: now,
        })),
      );
    }
    const insights = await tx
      .delete(threadInsights)
      .where(
        lt(threadInsights.lastSeenAt, new Date(now.getTime() - INSIGHT_RETENTION_MS)),
      )
      .returning({ threadId: threadInsights.threadId });
    const outcomes = await tx
      .delete(replyOutcomes)
      .where(
        lt(replyOutcomes.createdAt, new Date(now.getTime() - OUTCOME_RETENTION_MS)),
      )
      .returning({ id: replyOutcomes.id });
    return {
      expiredReplies: expired.length,
      ignoredReplies: ignored.length,
      deletedInsights: insights.length,
      deletedOutcomes: outcomes.length,
    };
  });
}
