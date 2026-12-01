import "server-only";

import { and, eq } from "drizzle-orm";
import { AI_CONSENT_VERSION } from "../ai/settings";
import { getDb } from "../db";
import { aiSettings, mailAccounts } from "../db/schema";
import { isDemoMode } from "../env";

type Database = ReturnType<typeof getDb>;
/** A database handle or an open transaction: both can read and write. */
export type Writer = Pick<Database, "select" | "insert" | "update" | "delete">;

/**
 * Runs `write` only while the feature is still on and, for a connected
 * account, while the account still exists. It holds a share lock on both
 * rows, so turning the feature off or removing the account waits for the
 * write to finish, and its cleanup then removes what was written. Returns
 * false when the write was skipped.
 */
export async function writeWhileFeatureOn(
  userId: string,
  accountId: string,
  feature: "focus" | "prepareReplies",
  write: (db: Writer) => Promise<void>,
): Promise<boolean> {
  if (isDemoMode()) {
    await write(undefined as unknown as Writer);
    return true;
  }
  return getDb().transaction(async (tx) => {
    const [settings] = await tx
      .select({
        enabled: aiSettings.enabled,
        composerEnabled: aiSettings.composerEnabled,
        prepareReplies: aiSettings.prepareRepliesEnabled,
        consentVersion: aiSettings.consentVersion,
      })
      .from(aiSettings)
      .where(eq(aiSettings.userId, userId))
      .for("share");
    const on =
      settings?.consentVersion === AI_CONSENT_VERSION &&
      settings.enabled &&
      (feature === "focus" ||
        (settings.composerEnabled && settings.prepareReplies));
    if (!on) return false;
    if (accountId !== "hosted") {
      const [account] = await tx
        .select({ id: mailAccounts.id })
        .from(mailAccounts)
        .where(and(eq(mailAccounts.id, accountId), eq(mailAccounts.userId, userId)))
        .for("share");
      if (!account) return false;
    }
    await write(tx);
    return true;
  });
}
