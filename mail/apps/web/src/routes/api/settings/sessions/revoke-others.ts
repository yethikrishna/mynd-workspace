import { createFileRoute } from "@tanstack/react-router";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { isDemoMode } from "@redakt/core/env";
import { getStartSessionUser, startAuth } from "@/src/server/auth.server";

export const Route = createFileRoute(
  "/api/settings/sessions/revoke-others",
)({
  server: {
    handlers: {
      POST: async () => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json(
            { error: "Your session has expired. Sign in again." },
            { status: 401 },
          );
        }
        if (isDemoMode()) return Response.json({ ok: true });
        if (!startAuth) {
          return Response.json(
            { error: "Session controls are unavailable. Try again later." },
            { status: 503 },
          );
        }
        try {
          await startAuth.api.revokeOtherSessions({
            headers: getRequestHeaders(),
          });
          return Response.json({ ok: true });
        } catch {
          return Response.json(
            { error: "Unable to sign out other sessions. Try again." },
            { status: 400 },
          );
        }
      },
    },
  },
});
