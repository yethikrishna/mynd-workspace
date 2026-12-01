import "server-only";

import {
  findGoogleOAuthAccount,
  findStoredMailAccount,
  updateMailAccountSyncState,
} from "../data/mail-accounts";
import { createDemoProvider } from "../demo/provider";
import { createMyndProvider } from "../mynd/provider";
import { isDemoMode } from "../env";
import { GmailClient } from "../gmail/client";
import { GmailProvider } from "../gmail/provider";
import { GmailCredentialError } from "../gmail/reauthorization";
import { resolveMailAccount } from "./accounts";
import type { MailProvider } from "./provider";
import { getServerAuth } from "../server-auth";
import type { SessionUser } from "../session-user";
import { createStalwartProvider } from "../stalwart/provider";

/**
 * Opens a mail provider for one of the user's accounts. It does not depend
 * on an incoming request, so route handlers and background jobs share it.
 */
export async function getMailProvider(
  user: SessionUser,
  accountId?: string | null,
  {
    markReauthorization = true,
  }: {
    /**
     * Whether a failed token fetch marks the account for reconnection.
     * Better Auth reports a revoked grant and a brief Google outage the same
     * way, so background jobs pass false and retry instead: only a request
     * from the user, who can reconnect right away, marks the account.
     */
    markReauthorization?: boolean;
  } = {},
): Promise<MailProvider> {
  const account = await resolveMailAccount(user, accountId);

  if (user.id.startsWith("mynd:") && user.accessToken) {
    return createMyndProvider(account, "https://apps.mynd.web.id", user.accessToken);
  }

  if (account.connector === "gmail") {
    // The demo's sample Gmail accounts are served from a catalog, so the
    // connector-specific parts of the app run without Google credentials.
    if (isDemoMode()) return createDemoProvider(user, account);

    const auth = getServerAuth();
    if (!auth) throw new Error("Google mail is unavailable in demo mode.");

    const stored = await findStoredMailAccount(user.id, account.id);
    const authAccount = stored?.authAccountId
      ? await findGoogleOAuthAccount(user.id, stored.authAccountId)
      : null;
    if (!stored || stored.connector !== "gmail" || !authAccount) {
      throw new Error("Google mail account not found.");
    }

    const fetchAccessToken = async () => {
      const token = await auth.api.getAccessToken({
        body: { accountId: authAccount.id, userId: user.id },
      });
      if (!token.accessToken) throw new Error("Google returned no access token.");
      return token.accessToken;
    };

    try {
      // Better Auth reports a revoked grant and a failed refresh the same
      // way, so try once more before asking the user to reconnect.
      const accessToken = await fetchAccessToken().catch(fetchAccessToken);
      return new GmailProvider(account, new GmailClient(accessToken, account.id));
    } catch (error) {
      if (!markReauthorization) {
        throw new Error("Google access token is unavailable.", { cause: error });
      }
      await updateMailAccountSyncState(account.id, {
        status: "reauthorize",
        subscriptionExpiresAt: null,
        lastError: "Reconnect Google to continue.",
      });
      throw new GmailCredentialError({ cause: error });
    }
  }

  if (account.connector === "hosted") {
    return isDemoMode()
      ? createDemoProvider(user, account)
      : createStalwartProvider(user, account);
  }

  throw new Error(`Unsupported mail connector: ${account.connector}`);
}
