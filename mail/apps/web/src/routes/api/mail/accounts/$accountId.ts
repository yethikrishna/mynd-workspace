import { createFileRoute } from "@tanstack/react-router";
import { disconnectGoogleMailAccount } from "@redakt/core/google/mail-accounts";
import { getStartSessionUser } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/mail/accounts/$accountId")({
  server: {
    handlers: {
      DELETE: async ({ params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const disconnected = await disconnectGoogleMailAccount(
          user,
          params.accountId,
        );
        return disconnected
          ? Response.json({ ok: true })
          : Response.json({ error: "Account not found" }, { status: 404 });
      },
    },
  },
});
