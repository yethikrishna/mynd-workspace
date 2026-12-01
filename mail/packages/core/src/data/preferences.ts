import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { userPreferences } from "../db/schema";
import {
  getDemoUserPreferences,
  saveDemoUserPreferences,
} from "../demo/store";
import { isDemoMode } from "../env";
import {
  defaultUserPreferences,
  normalizeUserPreferences,
  type UserPreferences,
} from "../preferences";
import type { SessionUser } from "../session-user";

export async function getUserPreferences(user: SessionUser) {
  if (isDemoMode()) return getDemoUserPreferences(user.id);
  const [row] = await getDb()
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id));
  return normalizeUserPreferences(row ?? defaultUserPreferences);
}

export async function updateUserPreferences(
  user: SessionUser,
  patch: Partial<UserPreferences>,
) {
  const current = await getUserPreferences(user);
  const next = normalizeUserPreferences({ ...current, ...patch });
  if (isDemoMode()) return saveDemoUserPreferences(user.id, next);

  const [saved] = await getDb()
    .insert(userPreferences)
    .values({ userId: user.id, ...next, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { ...next, updatedAt: new Date() },
    })
    .returning();
  return normalizeUserPreferences(saved);
}

export async function getLastMailAccountId(user: SessionUser) {
  if (isDemoMode()) return null;
  const [row] = await getDb()
    .select({ lastMailAccountId: userPreferences.lastMailAccountId })
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id));
  return row?.lastMailAccountId ?? null;
}

export async function rememberMailAccount(
  user: SessionUser,
  mailAccountId: string,
) {
  if (isDemoMode()) return;
  await getDb()
    .insert(userPreferences)
    .values({ userId: user.id, lastMailAccountId: mailAccountId })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { lastMailAccountId: mailAccountId },
    });
}
