import { createFileRoute } from "@tanstack/react-router";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { updateUserName } from "@redakt/core/data/accounts";
import { isDemoMode } from "@redakt/core/env";
import { getStartSessionUser, startAuth } from "@/src/server/auth.server";

function expiredSession() {
  return Response.json(
    { error: "Your session has expired. Sign in again." },
    { status: 401 },
  );
}

export const Route = createFileRoute("/api/me")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        return user ? Response.json({ user }) : expiredSession();
      },
      PATCH: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) return expiredSession();

        const body = (await request.json()) as { name?: string };
        if (!body.name?.trim()) {
          return Response.json(
            { error: "Enter a display name." },
            { status: 400 },
          );
        }

        const name = body.name.trim();
        try {
          if (!isDemoMode()) {
            if (!startAuth) {
              return Response.json(
                { error: "Account settings are unavailable. Try again later." },
                { status: 503 },
              );
            }
            await startAuth.api.updateUser({
              headers: getRequestHeaders(),
              body: { name },
            });
          }
          return Response.json({ user: await updateUserName(user, name) });
        } catch {
          return Response.json(
            {
              error:
                "Unable to save changes. Check your connection and try again.",
            },
            { status: 500 },
          );
        }
      },
    },
  },
});
