import { createFileRoute } from "@tanstack/react-router";
import { composeFromRequest } from "@redakt/core/mail/compose";
import { hasMailCapability } from "@redakt/core/mail/connectors";
import { MailError } from "@redakt/core/mail/errors";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/drafts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        try {
          const url = new URL(request.url);
          const provider = await getStartMailProvider(
            user,
            url.searchParams.get("account"),
          );
          if (!hasMailCapability(provider.account, "drafts")) {
            return Response.json(
              { error: "Drafts are not available for this account." },
              { status: 400 },
            );
          }
          const input = await composeFromRequest(request);
          return Response.json(
            await provider.saveDraft({ ...input, id: input.draftId }),
          );
        } catch (error) {
          if (error instanceof MailError) {
            return Response.json({ error: error.message }, { status: 400 });
          }
          console.error("mail/drafts", error);
          return Response.json(
            { error: "Unable to save this draft. Try again." },
            { status: 400 },
          );
        }
      },
      DELETE: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        if (!id) {
          return Response.json({ error: "Missing draft" }, { status: 400 });
        }
        const provider = await getStartMailProvider(
          user,
          url.searchParams.get("account"),
        );
        return (await provider.deleteDraft(id))
          ? Response.json({ ok: true })
          : Response.json({ error: "Draft not found" }, { status: 404 });
      },
    },
  },
});
