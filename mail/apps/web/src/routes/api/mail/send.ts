import { createFileRoute } from "@tanstack/react-router";
import { recordReplySent } from "@redakt/core/intelligence/record-reply";
import { composeFromRequest } from "@redakt/core/mail/compose";
import { hasAuthoredComposeContent } from "@redakt/core/mail/composer-footer";
import { MailError } from "@redakt/core/mail/errors";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/send")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        try {
          const input = await composeFromRequest(request);
          if (!input.to) {
            return Response.json({ error: "Add a recipient." }, { status: 400 });
          }
          if (!hasAuthoredComposeContent(input) && !input.attachments?.length) {
            return Response.json(
              { error: "Write a message or attach a file." },
              { status: 400 },
            );
          }
          const accountId = new URL(request.url).searchParams.get("account");
          const provider = await getStartMailProvider(user, accountId);
          const sent = await provider.send(input);
          if (input.threadId) {
            // Feedback only: it never affects whether the send succeeded.
            await recordReplySent(
              user,
              provider.account.id,
              input.threadId,
              input.text,
              [input.to, input.cc ?? ""]
                .join(",")
                .split(/[,;]+/)
                .map((entry) => entry.match(/<([^>]+)>/)?.[1] ?? entry),
            ).catch(() => undefined);
          }
          return Response.json(sent);
        } catch (error) {
          if (error instanceof MailError) {
            return Response.json({ error: error.message }, { status: 400 });
          }
          console.error("mail/send", error);
          return Response.json(
            { error: "Unable to send. Check the address and try again." + (error instanceof Error ? " [" + error.message.slice(0, 160) + "]" : "") },
            { status: 400 },
          );
        }
      },
    },
  },
});
