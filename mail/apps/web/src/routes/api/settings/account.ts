import { isAPIError } from "better-auth/api";
import { createFileRoute } from "@tanstack/react-router";
import {
  deleteCookie,
  getRequestHeaders,
} from "@tanstack/react-start/server";
import { DEMO_COOKIE } from "@redakt/core/demo/session-cookie";
import { deleteDemoUser, resetDemoSandboxUser } from "@redakt/core/demo/store";
import { isDemoMode, isDemoSandboxMode } from "@redakt/core/env";
import { getStartSessionUser, startAuth } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/settings/account")({
  server: {
    handlers: {
      DELETE: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json(
            { error: "Your session has expired. Sign in again." },
            { status: 401 },
          );
        }
        const body = (await request.json().catch(() => ({}))) as {
          password?: string;
        };
        if (!body.password) {
          return Response.json(
            { error: "Enter your password to delete the account." },
            { status: 400 },
          );
        }

        if (isDemoMode()) {
          if (isDemoSandboxMode()) resetDemoSandboxUser(user.id);
          else if (!deleteDemoUser(user.id, body.password)) {
            return Response.json(
              { error: "Password is incorrect. Enter it again." },
              { status: 400 },
            );
          }
          deleteCookie(DEMO_COOKIE, { path: "/" });
          return Response.json({ ok: true });
        }
        if (!startAuth) {
          return Response.json(
            { error: "Account deletion is unavailable. Try again later." },
            { status: 503 },
          );
        }

        try {
          await startAuth.api.deleteUser({
            headers: getRequestHeaders(),
            body: { password: body.password },
          });
          return Response.json({ ok: true });
        } catch (error) {
          const code = isAPIError(error) ? error.body?.code : undefined;
          if (
            code === "INVALID_PASSWORD" ||
            code === "CREDENTIAL_ACCOUNT_NOT_FOUND"
          ) {
            return Response.json(
              { error: "Password is incorrect. Enter it again." },
              { status: 400 },
            );
          }
          if (code === "SESSION_EXPIRED") {
            return Response.json(
              { error: "Your session has expired. Sign in again." },
              { status: 401 },
            );
          }
          console.error("Unable to delete account", error);
          return Response.json(
            { error: "Unable to delete the account right now. Try again." },
            { status: 500 },
          );
        }
      },
    },
  },
});
