import {
  applyMailCollectionAppearances,
  listMailCollectionAppearances,
} from "@redakt/core/data/collection-appearances";
import { isDemoMode } from "@redakt/core/env";
import { requiresGmailReauthorization } from "@redakt/core/gmail/reauthorization";
import { markGmailReauthorizationRequired } from "@redakt/core/gmail/sync";
import {
  defaultMailAccount,
  listMailAccounts,
} from "@redakt/core/mail/accounts";
import { mailFolderIds } from "@redakt/core/mail/routes";
import type { FolderCounts, MailCollection } from "@redakt/core/mail/types";
import { createFileRoute } from "@tanstack/react-router";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

const emptyFolderCounts = Object.fromEntries(
  mailFolderIds.map((folder) => [folder, 0])
) as FolderCounts;

/**
 * Everything a native client needs to draw the mail shell in one round trip:
 * the session user, every mailbox on the account, the selected mailbox, its
 * folder counts, and its folders or labels. The web app reads the same data
 * through a server function; this is the JSON shape of it.
 */
export const Route = createFileRoute("/api/mail/shell")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const accounts = await listMailAccounts(user);
        const requested = new URL(request.url).searchParams.get("account");
        const account =
          (requested
            ? accounts.find((item) => item.id === requested)
            : undefined) ?? defaultMailAccount(accounts);
        if (!account) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }

        let folderCounts: FolderCounts = emptyFolderCounts;
        let collections: MailCollection[] = [];
        let { status } = account;
        if (status === "connected") {
          try {
            const provider = await getStartMailProvider(user, account.id);
            [folderCounts, collections] = await Promise.all([
              provider.getFolderCounts(),
              Promise.all([
                provider.listCollections(),
                listMailCollectionAppearances(user, account.id),
              ]).then(([listed, appearances]) =>
                applyMailCollectionAppearances(listed, appearances)
              ),
            ]);
          } catch (error) {
            if (
              account.connector !== "gmail" ||
              !requiresGmailReauthorization(error)
            ) {
              throw error;
            }
            await markGmailReauthorizationRequired(account.id);
            status = "reauthorize";
          }
        }

        return Response.json(
          {
            account: { ...account, status },
            accounts,
            collections,
            demoMode: isDemoMode(),
            folderCounts,
            user,
          },
          { headers: { "Cache-Control": "private, no-store" } }
        );
      },
    },
  },
});
