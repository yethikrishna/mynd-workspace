import { createFileRoute } from "@tanstack/react-router";
import { matchesBearerToken } from "@redakt/core/crypto/tokens";
import { listMailAccountsNeedingSubscription } from "@redakt/core/data/mail-accounts";
import { getMailSyncCronSecret } from "@redakt/core/env";
import { ensureGmailSubscription } from "@redakt/core/gmail/sync";

const RENEW_BEFORE_MS = 36 * 60 * 60 * 1000;

export const Route = createFileRoute("/api/mail/sync/renew")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = getMailSyncCronSecret();
        if (!matchesBearerToken(request.headers.get("authorization"), secret)) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const accounts = await listMailAccountsNeedingSubscription(
          new Date(Date.now() + RENEW_BEFORE_MS),
        );
        const results = await Promise.allSettled(
          accounts.map((account) =>
            ensureGmailSubscription({ id: account.userId }, account.id),
          ),
        );
        return Response.json({
          checked: accounts.length,
          renewed: results.filter((result) => result.status === "fulfilled")
            .length,
          failed: results.filter((result) => result.status === "rejected").length,
        });
      },
    },
  },
});
