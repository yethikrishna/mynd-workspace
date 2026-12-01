import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, setCookie } from "@tanstack/react-start/server";
import {
  authenticateDemoUser,
  createDemoUser,
  resetDemoSandboxUser,
} from "@redakt/core/demo/store";
import { DEMO_COOKIE } from "@redakt/core/demo/session-cookie";
import { isDemoMode, isDemoSandboxMode } from "@redakt/core/env";
import { getStartSessionUser } from "@/src/server/auth.server";

const DEMO_SESSION_SECONDS = 60 * 60 * 24 * 14;

function setDemoSession(userId: string) {
  setCookie(DEMO_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: DEMO_SESSION_SECONDS,
  });

  return Response.json({ ok: true });
}

export const Route = createFileRoute("/api/auth/demo")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isDemoMode()) {
          return Response.json({ error: "Demo auth is off" }, { status: 404 });
        }

        const body = (await request.json().catch(() => ({}))) as {
          email?: string;
          password?: string;
          name?: string;
        };

        if (!body.email || !body.password) {
          return Response.json(
            { error: "Missing email or password" },
            { status: 400 },
          );
        }

        const user = body.name
          ? createDemoUser({
              email: body.email,
              name: body.name,
              password: body.password,
            })
          : authenticateDemoUser(body.email, body.password);

        if (!user) {
          return Response.json(
            {
              error:
                "Unable to sign in. Check email and password, then try again.",
            },
            { status: 401 },
          );
        }

        return setDemoSession(user.id);
      },
      DELETE: async () => {
        if (isDemoSandboxMode()) {
          const user = await getStartSessionUser();
          if (user) resetDemoSandboxUser(user.id);
        }

        deleteCookie(DEMO_COOKIE, { path: "/" });
        return Response.json({ ok: true });
      },
    },
  },
});
