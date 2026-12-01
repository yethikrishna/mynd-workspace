import { createFileRoute } from "@tanstack/react-router";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { isDemoMode } from "@redakt/core/env";
import type { PublicSession } from "@redakt/core/security";
import { getStartSessionUser, startAuth } from "@/src/server/auth.server";

function unauthorized() {
  return Response.json(
    { error: "Your session has expired. Sign in again." },
    { status: 401 },
  );
}

export const Route = createFileRoute("/api/settings/sessions/")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        if (!user) return unauthorized();
        if (isDemoMode()) {
          const now = new Date();
          const session: PublicSession = {
            id: "demo-current",
            current: true,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
            expiresAt: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
            userAgent: getRequestHeaders().get("user-agent"),
          };
          return Response.json({ sessions: [session] });
        }
        if (!startAuth) {
          return Response.json(
            { error: "Session controls are unavailable. Try again later." },
            { status: 503 },
          );
        }
        try {
          const requestHeaders = getRequestHeaders();
          const [current, sessions] = await Promise.all([
            startAuth.api.getSession({ headers: requestHeaders }),
            startAuth.api.listSessions({ headers: requestHeaders }),
          ]);
          return Response.json({
            sessions: sessions.map((session): PublicSession => ({
              id: session.id,
              current: session.id === current?.session.id,
              createdAt: session.createdAt.toISOString(),
              updatedAt: session.updatedAt.toISOString(),
              expiresAt: session.expiresAt.toISOString(),
              ipAddress: session.ipAddress,
              userAgent: session.userAgent,
            })),
          });
        } catch {
          return Response.json(
            { error: "Unable to load sessions. Sign in again to continue." },
            { status: 400 },
          );
        }
      },
      DELETE: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) return unauthorized();
        const body = (await request.json()) as { id?: string };
        if (!body.id) {
          return Response.json({ error: "Choose a session." }, { status: 400 });
        }
        if (isDemoMode()) {
          return Response.json(
            { error: "The demo only has your current session." },
            { status: 400 },
          );
        }
        if (!startAuth) {
          return Response.json(
            { error: "Session controls are unavailable. Try again later." },
            { status: 503 },
          );
        }
        try {
          const requestHeaders = getRequestHeaders();
          const [current, sessions] = await Promise.all([
            startAuth.api.getSession({ headers: requestHeaders }),
            startAuth.api.listSessions({ headers: requestHeaders }),
          ]);
          const session = sessions.find((item) => item.id === body.id);
          if (!session) {
            return Response.json(
              { error: "This session is no longer active." },
              { status: 404 },
            );
          }
          if (session.id === current?.session.id) {
            return Response.json(
              { error: "Use Sign out to end your current session." },
              { status: 400 },
            );
          }
          await startAuth.api.revokeSession({
            headers: requestHeaders,
            body: { token: session.token },
          });
          return Response.json({ ok: true });
        } catch {
          return Response.json(
            { error: "Unable to sign out this session. Try again." },
            { status: 400 },
          );
        }
      },
    },
  },
});
