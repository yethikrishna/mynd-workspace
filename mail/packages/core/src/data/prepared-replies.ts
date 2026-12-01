import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import type { ComposeSuggestion } from "../ai/compose";
import { decryptSecret, encryptSecret } from "../crypto/secret";
import { getDb } from "../db";
import { preparedReplies } from "../db/schema";
import { isDemoMode } from "../env";
import type { Writer } from "./feature-guard";

/** Prepared replies nobody used are deleted after this long. */
export const PREPARED_REPLY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * ready: waiting to be offered. inserted: put in a composer, not yet sent.
 * dismissed: the user removed it. used: sent, with or without edits.
 */
export type PreparedReplyStatus = "ready" | "inserted" | "dismissed" | "used";

export type PreparedReply = {
  threadId: string;
  fingerprint: string;
  senderEmail: string;
  suggestion: ComposeSuggestion;
  status: PreparedReplyStatus;
  createdAt: Date;
};

type StoredReply = Omit<PreparedReply, "suggestion"> & { suggestion: string };

type DemoGlobals = typeof globalThis & {
  __redaktDemoPreparedReplies?: Map<string, StoredReply>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoReplies =
  demoGlobals.__redaktDemoPreparedReplies ?? new Map<string, StoredReply>();
demoGlobals.__redaktDemoPreparedReplies = demoReplies;

function demoKey(userId: string, accountId: string, threadId: string) {
  return `${userId}:${accountId}:${threadId}`;
}

function decode(row: StoredReply): PreparedReply | null {
  try {
    const suggestion = JSON.parse(decryptSecret(row.suggestion)) as ComposeSuggestion;
    return Array.isArray(suggestion?.blocks) ? { ...row, suggestion } : null;
  } catch {
    return null;
  }
}

export async function getPreparedReply(
  userId: string,
  accountId: string,
  threadId: string,
): Promise<PreparedReply | null> {
  if (isDemoMode()) {
    const row = demoReplies.get(demoKey(userId, accountId, threadId));
    return row ? decode(row) : null;
  }
  const [row] = await getDb()
    .select()
    .from(preparedReplies)
    .where(
      and(
        eq(preparedReplies.userId, userId),
        eq(preparedReplies.accountId, accountId),
        eq(preparedReplies.threadId, threadId),
      ),
    );
  return row
    ? decode({ ...row, status: row.status as PreparedReplyStatus })
    : null;
}

export async function savePreparedReply(
  userId: string,
  accountId: string,
  reply: Omit<PreparedReply, "status" | "createdAt">,
  db?: Writer,
) {
  const now = new Date();
  const stored = {
    fingerprint: reply.fingerprint,
    senderEmail: reply.senderEmail,
    suggestion: encryptSecret(JSON.stringify(reply.suggestion)),
    status: "ready" as const,
    createdAt: now,
    expiresAt: new Date(now.getTime() + PREPARED_REPLY_TTL_MS),
  };
  if (isDemoMode()) {
    demoReplies.set(demoKey(userId, accountId, reply.threadId), {
      threadId: reply.threadId,
      ...stored,
    });
    return;
  }
  await (db ?? getDb())
    .insert(preparedReplies)
    .values({ userId, accountId, threadId: reply.threadId, ...stored })
    .onConflictDoUpdate({
      target: [
        preparedReplies.userId,
        preparedReplies.accountId,
        preparedReplies.threadId,
      ],
      set: stored,
    });
}

/**
 * Moves a reply to `status`, only from one of the `from` states when given,
 * so a stale request cannot undo a later change.
 */
export async function setPreparedReplyStatus(
  userId: string,
  accountId: string,
  threadId: string,
  status: PreparedReplyStatus,
  from?: readonly PreparedReplyStatus[],
) {
  if (isDemoMode()) {
    const key = demoKey(userId, accountId, threadId);
    const row = demoReplies.get(key);
    if (row && (!from || from.includes(row.status))) {
      demoReplies.set(key, { ...row, status });
    }
    return;
  }
  await getDb()
    .update(preparedReplies)
    .set({ status })
    .where(
      and(
        eq(preparedReplies.userId, userId),
        eq(preparedReplies.accountId, accountId),
        eq(preparedReplies.threadId, threadId),
        ...(from ? [inArray(preparedReplies.status, [...from])] : []),
      ),
    );
}

/** Replies that can still be offered: not yet used or removed. */
export function isOfferable(status: PreparedReplyStatus) {
  return status === "ready" || status === "inserted";
}

export type PreparedReplyState = {
  fingerprint: string;
  status: PreparedReplyStatus;
};

/** Every prepared reply's fingerprint and status, by thread, for one mailbox. */
export async function listPreparedReplyStates(
  userId: string,
  accountId: string,
): Promise<Map<string, PreparedReplyState>> {
  if (isDemoMode()) {
    const prefix = `${userId}:${accountId}:`;
    return new Map(
      [...demoReplies.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, row]) => [
          row.threadId,
          { fingerprint: row.fingerprint, status: row.status },
        ]),
    );
  }
  const rows = await getDb()
    .select({
      threadId: preparedReplies.threadId,
      fingerprint: preparedReplies.fingerprint,
      status: preparedReplies.status,
    })
    .from(preparedReplies)
    .where(
      and(
        eq(preparedReplies.userId, userId),
        eq(preparedReplies.accountId, accountId),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.threadId,
      { fingerprint: row.fingerprint, status: row.status as PreparedReplyStatus },
    ]),
  );
}

export async function deletePreparedRepliesFor(userId: string, accountId?: string) {
  if (isDemoMode()) {
    const prefix = accountId ? `${userId}:${accountId}:` : `${userId}:`;
    for (const key of [...demoReplies.keys()]) {
      if (key.startsWith(prefix)) demoReplies.delete(key);
    }
    return;
  }
  await getDb()
    .delete(preparedReplies)
    .where(
      accountId
        ? and(
            eq(preparedReplies.userId, userId),
            eq(preparedReplies.accountId, accountId),
          )
        : eq(preparedReplies.userId, userId),
    );
}
