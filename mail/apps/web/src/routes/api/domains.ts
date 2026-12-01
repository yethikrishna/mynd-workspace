import { createFileRoute } from "@tanstack/react-router";
import { getDomainProvider } from "@redakt/core/mail/get-domain-provider";
import { getStartSessionUser } from "@/src/server/auth.server";

function expiredSession() {
  return Response.json(
    { error: "Your session has expired. Sign in again." },
    { status: 401 },
  );
}

export const Route = createFileRoute("/api/domains")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        if (!user) return expiredSession();

        const domains = await getDomainProvider(user).listDomains();
        return Response.json({ domains });
      },
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) return expiredSession();

        const body = (await request.json()) as {
          name?: string;
          mailbox?: string;
          password?: string;
        };
        if (!body.name) {
          return Response.json({ error: "Enter a domain." }, { status: 400 });
        }

        try {
          const domain = await getDomainProvider(user).addDomain(
            body.name.trim().toLowerCase(),
            (body.mailbox ?? "you").trim().toLowerCase(),
            body.password,
          );
          return Response.json({ domain });
        } catch {
          return Response.json(
            { error: "Unable to add this domain. Check the name, then try again." },
            { status: 400 },
          );
        }
      },
    },
  },
});
