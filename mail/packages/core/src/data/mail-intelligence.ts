import "server-only";

import { and, eq, gt, inArray, max } from "drizzle-orm";
import { AI_CONSENT_VERSION } from "../ai/settings";
import { getDb } from "../db";
import {
  aiSettings,
  mailAccounts,
  mailboxes,
  session,
  user,
} from "../db/schema";
import { HOSTED_MAIL_ACCOUNT_ID } from "../mail/accounts";
import type { SessionUser } from "../session-user";
import { deleteFocusSnapshots } from "./focus-snapshots";
import { deletePreparedRepliesFor } from "./prepared-replies";
import { deleteReplyOutcomes } from "./reply-outcomes";
import { deleteThreadInsights } from "./thread-insights";

/**
 * Deletes everything Redakt derived from a user's mail, for every mailbox or
 * just one. Turning a feature off removes its stored output, not only future
 * processing.
 */
export async function deleteMailIntelligence(userId: string, accountId?: string) {
  await Promise.all([
    deleteFocusSnapshots(userId, accountId),
    deleteThreadInsights(userId, accountId),
    deletePreparedRepliesFor(userId, accountId),
    deleteReplyOutcomes(userId, accountId),
  ]);
}

/** Deletes drafted replies when only "Draft replies in advance" is off. */
export async function deletePreparedReplies(userId: string) {
  await Promise.all([deletePreparedRepliesFor(userId), deleteReplyOutcomes(userId)]);
}

export type IngestTarget = { userId: string; accountId: string };

/**
 * Mailboxes the worker keeps ready: Focus on with current consent, a session
 * active since `activeSince`, and a connected Gmail account or hosted mailbox.
 */
export async function listIngestTargets(activeSince: Date): Promise<IngestTarget[]> {
  const db = getDb();
  const activeUsers = await db
    .select({ userId: aiSettings.userId })
    .from(aiSettings)
    .innerJoin(session, eq(session.userId, aiSettings.userId))
    .where(
      and(
        eq(aiSettings.enabled, true),
        eq(aiSettings.consentVersion, AI_CONSENT_VERSION),
      ),
    )
    .groupBy(aiSettings.userId)
    .having(gt(max(session.updatedAt), activeSince));
  const userIds = activeUsers.map((row) => row.userId);
  if (userIds.length === 0) return [];

  const [gmail, hosted] = await Promise.all([
    db
      .select({ userId: mailAccounts.userId, accountId: mailAccounts.id })
      .from(mailAccounts)
      .where(
        and(
          inArray(mailAccounts.userId, userIds),
          eq(mailAccounts.connector, "gmail"),
          eq(mailAccounts.status, "connected"),
        ),
      ),
    db
      .selectDistinct({ userId: mailboxes.userId })
      .from(mailboxes)
      .where(inArray(mailboxes.userId, userIds)),
  ]);
  return [
    ...hosted.map((row) => ({
      userId: row.userId,
      accountId: HOSTED_MAIL_ACCOUNT_ID,
    })),
    ...gmail,
  ];
}

export async function findSessionUserById(userId: string): Promise<SessionUser | null> {
  const [row] = await getDb()
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
    })
    .from(user)
    .where(eq(user.id, userId));
  return row ?? null;
}
