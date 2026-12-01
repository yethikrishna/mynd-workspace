import { createFileRoute } from "@tanstack/react-router";
import { syncMailAccount } from "@redakt/core/mail/sync";
import { getStartSessionUser } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/mail/accounts/$accountId/sync")({
  server: {
    handlers: {
      POST: async ({ params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        try {
          return Response.json(await syncMailAccount(user, params.accountId));
        } catch (error) {
          console.error("mail/sync", error);
          return Response.json(
            { error: "Unable to refresh this account." },
            { status: 503 },
          );
        }
      },
    },
  },
});
