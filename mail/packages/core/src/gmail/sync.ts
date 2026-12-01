import "server-only";

import {
  findStoredMailAccount,
  updateMailAccountSyncState,
} from "../data/mail-accounts";
import { getGooglePubSubConfig } from "../env";
import { getGoogleAccessToken } from "../google/mail-accounts";
import type { SessionUser } from "../session-user";
import { GmailClient } from "./client";
import {
  createGmailWatch,
  isGmailReauthorizationError,
  readGmailHistory,
} from "./sync-core";

const SUBSCRIPTION_RENEWAL_WINDOW_MS = 24 * 60 * 60 * 1000;
// watch() costs 100 quota units. The sync poll asks every 30 s while no
// subscription exists, so wait this long after a failure before trying again.
const WATCH_RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;
const failedWatchAt = new Map<string, number>();

export async function syncGmailAccount(
  user: Pick<SessionUser, "id">,
  accountId: string,
) {
  const state = await requireGmailState(user.id, accountId);
  try {
    const client = new GmailClient(
      await getGoogleAccessToken(user, accountId),
      accountId,
    );
    const { cursor, changed } = await readGmailHistory(
      client,
      state.syncCursor,
    );
    if (changed) GmailClient.invalidateMailbox(accountId);
    const updated = await updateMailAccountSyncState(accountId, {
      syncCursor: cursor,
      changed,
      synced: true,
      status: "connected",
      lastError: null,
    });
    await ensureGmailSubscription(
      user,
      accountId,
      client,
      updated ?? state,
    ).catch(() => undefined);
    return {
      changed,
      revision: updated?.syncRevision ?? state.syncRevision,
    };
  } catch (error) {
    if (isGmailReauthorizationError(error)) {
      await markGmailReauthorizationRequired(accountId);
    }
    throw error;
  }
}

export async function ensureGmailSubscription(
  user: Pick<SessionUser, "id">,
  accountId: string,
  existingClient?: GmailClient,
  existingState?: Awaited<ReturnType<typeof requireGmailState>>,
) {
  const config = getGooglePubSubConfig();
  if (!config) return null;
  const state = existingState ?? (await requireGmailState(user.id, accountId));
  if (
    state.subscriptionExpiresAt &&
    state.subscriptionExpiresAt.getTime() - Date.now() >
      SUBSCRIPTION_RENEWAL_WINDOW_MS
  ) {
    return state;
  }
  const lastFailure = failedWatchAt.get(accountId);
  if (
    lastFailure !== undefined &&
    Date.now() - lastFailure < WATCH_RETRY_AFTER_FAILURE_MS
  ) {
    return state;
  }
  try {
    const client =
      existingClient ??
      new GmailClient(await getGoogleAccessToken(user, accountId), accountId);
    const watch = await createGmailWatch(client, config.topicName);
    failedWatchAt.delete(accountId);
    return updateMailAccountSyncState(accountId, {
      syncCursor: watch.historyId,
      subscriptionExpiresAt: watch.expiresAt,
      lastError: null,
    });
  } catch (error) {
    failedWatchAt.set(accountId, Date.now());
    if (isGmailReauthorizationError(error)) {
      await markGmailReauthorizationRequired(accountId);
    } else {
      await updateMailAccountSyncState(accountId, {
        lastError: "Gmail push renewal failed.",
      });
    }
    throw error;
  }
}

export function markGmailReauthorizationRequired(accountId: string) {
  return updateMailAccountSyncState(accountId, {
    status: "reauthorize",
    subscriptionExpiresAt: null,
    lastError: "Reconnect Google to continue.",
  });
}

export function markGmailAccountConnected(accountId: string) {
  return updateMailAccountSyncState(accountId, {
    status: "connected",
    lastError: null,
  });
}

async function requireGmailState(userId: string, accountId: string) {
  const state = await findStoredMailAccount(userId, accountId);
  if (!state || state.connector !== "gmail") {
    throw new Error("Gmail account not found.");
  }
  return state;
}
