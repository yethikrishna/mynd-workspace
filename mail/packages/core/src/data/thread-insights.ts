import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import type { FocusCategory } from "../ai/focus";
import { getDb } from "../db";
import { threadInsights } from "../db/schema";
import { isDemoMode } from "../env";
import type { Writer } from "./feature-guard";

export type ThreadInsight = {
  threadId: string;
  fingerprint: string;
  category: FocusCategory;
  confidence: number;
  replyProbability: number | null;
  senderEmail: string;
  analyzedAt: Date;
};

type DemoGlobals = typeof globalThis & {
  __redaktDemoThreadInsights?: Map<string, ThreadInsight>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoInsights =
  demoGlobals.__redaktDemoThreadInsights ?? new Map<string, ThreadInsight>();
demoGlobals.__redaktDemoThreadInsights = demoInsights;

function demoKey(userId: string, accountId: string, threadId: string) {
  return `${userId}:${accountId}:${threadId}`;
}

export async function getThreadInsights(
  userId: string,
  accountId: string,
  threadIds: readonly string[],
): Promise<Map<string, ThreadInsight>> {
  if (threadIds.length === 0) return new Map();
  if (isDemoMode()) {
    return new Map(
      threadIds.flatMap((threadId) => {
        const insight = demoInsights.get(demoKey(userId, accountId, threadId));
        return insight ? [[threadId, insight] as const] : [];
      }),
    );
  }
  const rows = await getDb()
    .select()
    .from(threadInsights)
    .where(
      and(
        eq(threadInsights.userId, userId),
        eq(threadInsights.accountId, accountId),
        inArray(threadInsights.threadId, [...threadIds]),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.threadId,
      {
        threadId: row.threadId,
        fingerprint: row.fingerprint,
        category: row.category as FocusCategory,
        confidence: row.confidence,
        replyProbability: row.replyProbability,
        senderEmail: row.senderEmail,
        analyzedAt: row.analyzedAt,
      },
    ]),
  );
}

/** Stores new insights and marks every listed conversation as seen now. */
export async function saveThreadInsights(
  userId: string,
  accountId: string,
  insights: readonly ThreadInsight[],
  seenThreadIds: readonly string[],
  db?: Writer,
) {
  const now = new Date();
  if (isDemoMode()) {
    for (const insight of insights) {
      demoInsights.set(demoKey(userId, accountId, insight.threadId), insight);
    }
    return;
  }
  const writer = db ?? getDb();
  for (const insight of insights) {
    const values = {
      fingerprint: insight.fingerprint,
      category: insight.category,
      confidence: insight.confidence,
      replyProbability: insight.replyProbability,
      senderEmail: insight.senderEmail,
      analyzedAt: insight.analyzedAt,
      lastSeenAt: now,
    };
    await writer
      .insert(threadInsights)
      .values({ userId, accountId, threadId: insight.threadId, ...values })
      .onConflictDoUpdate({
        target: [
          threadInsights.userId,
          threadInsights.accountId,
          threadInsights.threadId,
        ],
        set: values,
      });
  }
  if (seenThreadIds.length > 0) {
    await writer
      .update(threadInsights)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(threadInsights.userId, userId),
          eq(threadInsights.accountId, accountId),
          inArray(threadInsights.threadId, [...seenThreadIds]),
        ),
      );
  }
}

export async function deleteThreadInsights(userId: string, accountId?: string) {
  if (isDemoMode()) {
    const prefix = accountId ? `${userId}:${accountId}:` : `${userId}:`;
    for (const key of [...demoInsights.keys()]) {
      if (key.startsWith(prefix)) demoInsights.delete(key);
    }
    return;
  }
  await getDb()
    .delete(threadInsights)
    .where(
      accountId
        ? and(
            eq(threadInsights.userId, userId),
            eq(threadInsights.accountId, accountId),
          )
        : eq(threadInsights.userId, userId),
    );
}
