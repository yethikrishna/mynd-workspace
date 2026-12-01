import { createFileRoute } from "@tanstack/react-router";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/recipients")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const accountId = new URL(request.url).searchParams.get("account");
        const provider = await getStartMailProvider(user, accountId);
        return Response.json(
          { recipients: await provider.listRecipientSuggestions() },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      },
    },
  },
});
