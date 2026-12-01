import "server-only";

import { and, eq } from "drizzle-orm";
import type { FocusResult } from "../ai/focus";
import {
  parseStoredFocusSnapshot,
  serializeFocusSnapshot,
  type StoredFocusSnapshot,
} from "../ai/focus-snapshot";
import { decryptSecret, encryptSecret } from "../crypto/secret";
import { getDb } from "../db";
import { focusSnapshots } from "../db/schema";
import { isDemoMode } from "../env";
import type { Writer } from "./feature-guard";
import type { SessionUser } from "../session-user";

type DemoGlobals = typeof globalThis & {
  __redaktDemoFocusSnapshots?: Map<string, string>;
};

const demoGlobals = globalThis as DemoGlobals;
const demoSnapshots =
  demoGlobals.__redaktDemoFocusSnapshots ?? new Map<string, string>();
demoGlobals.__redaktDemoFocusSnapshots = demoSnapshots;

function demoKey(userId: string, accountId: string) {
  return `${userId}:${accountId}`;
}

export async function getFocusSnapshot(
  user: Pick<SessionUser, "id">,
  accountId: string,
): Promise<StoredFocusSnapshot | null> {
  if (isDemoMode()) {
    const stored = demoSnapshots.get(demoKey(user.id, accountId));
    return stored ? parseStoredFocusSnapshot(stored) : null;
  }
  const [row] = await getDb()
    .select({ items: focusSnapshots.items })
    .from(focusSnapshots)
    .where(
      and(
        eq(focusSnapshots.userId, user.id),
        eq(focusSnapshots.accountId, accountId),
      ),
    );
  if (!row) return null;
  try {
    return parseStoredFocusSnapshot(decryptSecret(row.items));
  } catch {
    // The key that wrote it was retired. Focus rebuilds on the next visit.
    return null;
  }
}

export async function saveFocusSnapshot(
  user: Pick<SessionUser, "id">,
  accountId: string,
  result: FocusResult,
  db?: Writer,
) {
  const serialized = serializeFocusSnapshot(result);
  if (isDemoMode()) {
    demoSnapshots.set(demoKey(user.id, accountId), serialized);
    return;
  }
  const values = {
    items: encryptSecret(serialized),
    analyzedAt: new Date(result.analyzedAt),
    updatedAt: new Date(),
  };
  await (db ?? getDb())
    .insert(focusSnapshots)
    .values({ userId: user.id, accountId, ...values })
    .onConflictDoUpdate({
      target: [focusSnapshots.userId, focusSnapshots.accountId],
      set: values,
    });
}

/** Deletes one user's stored Focus results, for every mailbox or just one. */
export async function deleteFocusSnapshots(userId: string, accountId?: string) {
  if (isDemoMode()) {
    for (const key of [...demoSnapshots.keys()]) {
      if (
        accountId
          ? key === demoKey(userId, accountId)
          : key.startsWith(`${userId}:`)
      ) {
        demoSnapshots.delete(key);
      }
    }
    return;
  }
  await getDb()
    .delete(focusSnapshots)
    .where(
      accountId
        ? and(
            eq(focusSnapshots.userId, userId),
            eq(focusSnapshots.accountId, accountId),
          )
        : eq(focusSnapshots.userId, userId),
    );
}
