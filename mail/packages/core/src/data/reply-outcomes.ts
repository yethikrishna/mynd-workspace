import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import {
  isSenderSuppressed,
  replyOutcomes as outcomeIds,
  type ReplyOutcome,
  type ReplyOutcomeCounts,
} from "../intelligence/reply-feedback";
import { getDb } from "../db";
import { replyOutcomes } from "../db/schema";
import { isDemoMode } from "../env";

/** Only this much history decides whether a sender is suppressed. */
const SUPPRESSION_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

type OutcomeRow = {
  userId: string;
  accountId: string;
  threadId: string;
  senderEmail: string;
  outcome: ReplyOutcome;
  similarity: number | null;
  createdAt: Date;
};

type DemoGlobals = typeof globalThis & { __redaktDemoReplyOutcomes?: OutcomeRow[] };
const demoGlobals = globalThis as DemoGlobals;
const demoOutcomes = (demoGlobals.__redaktDemoReplyOutcomes ??= []);

export async function recordReplyOutcome(
  row: Omit<OutcomeRow, "createdAt" | "similarity"> & { similarity?: number | null },
) {
  const value = {
    ...row,
    senderEmail: row.senderEmail.toLowerCase(),
    similarity: row.similarity ?? null,
    createdAt: new Date(),
  };
  if (isDemoMode()) {
    demoOutcomes.push(value);
    return;
  }
  await getDb().insert(replyOutcomes).values({ id: randomUUID(), ...value });
}

/** Senders whose recent drafts went unused, so no more are prepared. */
export async function listSuppressedSenders(userId: string): Promise<Set<string>> {
  const since = new Date(Date.now() - SUPPRESSION_WINDOW_MS);
  const rows = isDemoMode()
    ? demoOutcomes
        .filter((row) => row.userId === userId && row.createdAt > since)
        .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    : await getDb()
        .select({
          senderEmail: replyOutcomes.senderEmail,
          outcome: replyOutcomes.outcome,
        })
        .from(replyOutcomes)
        .where(and(eq(replyOutcomes.userId, userId), gt(replyOutcomes.createdAt, since)))
        .orderBy(desc(replyOutcomes.createdAt));
  const bySender = new Map<string, ReplyOutcome[]>();
  for (const row of rows) {
    const list = bySender.get(row.senderEmail) ?? [];
    list.push(row.outcome as ReplyOutcome);
    bySender.set(row.senderEmail, list);
  }
  return new Set(
    [...bySender].filter(([, outcomes]) => isSenderSuppressed(outcomes)).map(([sender]) => sender),
  );
}

/** Outcome counts across all users since a point in time. */
export async function countReplyOutcomes(since: Date): Promise<ReplyOutcomeCounts> {
  const counts = Object.fromEntries(outcomeIds.map((id) => [id, 0])) as ReplyOutcomeCounts;
  const rows = isDemoMode()
    ? demoOutcomes
        .filter((row) => row.createdAt > since)
        .map((row) => ({ outcome: row.outcome, count: 1 }))
    : await getDb()
        .select({ outcome: replyOutcomes.outcome, count: sql<number>`count(*)::int` })
        .from(replyOutcomes)
        .where(gt(replyOutcomes.createdAt, since))
        .groupBy(replyOutcomes.outcome);
  for (const row of rows) {
    if (row.outcome in counts) counts[row.outcome as ReplyOutcome] += row.count;
  }
  return counts;
}

export async function deleteReplyOutcomes(userId: string, accountId?: string) {
  if (isDemoMode()) {
    for (let index = demoOutcomes.length - 1; index >= 0; index -= 1) {
      const row = demoOutcomes[index];
      if (row.userId === userId && (!accountId || row.accountId === accountId)) {
        demoOutcomes.splice(index, 1);
      }
    }
    return;
  }
  await getDb()
    .delete(replyOutcomes)
    .where(
      accountId
        ? and(eq(replyOutcomes.userId, userId), eq(replyOutcomes.accountId, accountId))
        : eq(replyOutcomes.userId, userId),
    );
}
