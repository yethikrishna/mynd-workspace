import { createFileRoute } from "@tanstack/react-router";
import { getDomainProvider } from "@redakt/core/mail/get-domain-provider";
import { getStartSessionUser } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/domains/$id/verify")({
  server: {
    handlers: {
      POST: async ({ params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json(
            { error: "Your session has expired. Sign in again." },
            { status: 401 },
          );
        }

        try {
          const domain = await getDomainProvider(user).verifyDomain(params.id);
          return Response.json({ domain });
        } catch {
          return Response.json(
            { error: "Unable to check DNS. Check your connection and try again." },
            { status: 400 },
          );
        }
      },
    },
  },
});
