import { createFileRoute } from "@tanstack/react-router";
import { getAppUrl } from "@redakt/core/env";
import { completeGoogleMailAccounts } from "@redakt/core/google/mail-accounts";
import { gmailCompletionRedirectUrl } from "@redakt/core/google/oauth";
import { ensureGmailSubscription } from "@redakt/core/gmail/sync";
import { getStartSessionUser } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/mail/accounts/google/complete")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.redirect(
            gmailCompletionRedirectUrl(getAppUrl(), "unauthorized"),
          );
        }

        const connected = await completeGoogleMailAccounts(user);
        await Promise.allSettled(
          connected.map((account) => ensureGmailSubscription(user, account.id)),
        );
        return Response.redirect(
          gmailCompletionRedirectUrl(
            getAppUrl(),
            connected.length > 0 ? "connected" : "error",
          ),
        );
      },
    },
  },
});
