import { createFileRoute } from "@tanstack/react-router";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { changeDemoPassword } from "@redakt/core/demo/store";
import { isDemoMode } from "@redakt/core/env";
import { getStartSessionUser, startAuth } from "@/src/server/auth.server";

export const Route = createFileRoute("/api/settings/password")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json(
            { error: "Your session has expired. Sign in again." },
            { status: 401 },
          );
        }
        const body = (await request.json()) as {
          currentPassword?: string;
          newPassword?: string;
          confirmPassword?: string;
          revokeOtherSessions?: boolean;
        };
        if (!body.currentPassword) {
          return Response.json(
            { error: "Enter your current password." },
            { status: 400 },
          );
        }
        if (!body.newPassword || body.newPassword.length < 8) {
          return Response.json(
            { error: "Use at least 8 characters for your new password." },
            { status: 400 },
          );
        }
        if (body.newPassword !== body.confirmPassword) {
          return Response.json(
            { error: "Enter the same new password in both fields." },
            { status: 400 },
          );
        }
        if (body.currentPassword === body.newPassword) {
          return Response.json(
            {
              error:
                "Choose a new password that differs from your current password.",
            },
            { status: 400 },
          );
        }

        if (isDemoMode()) {
          return changeDemoPassword(
            user.id,
            body.currentPassword,
            body.newPassword,
          )
            ? Response.json({ ok: true })
            : Response.json(
                { error: "Current password is incorrect. Enter it again." },
                { status: 400 },
              );
        }
        if (!startAuth) {
          return Response.json(
            { error: "Password settings are unavailable. Try again later." },
            { status: 503 },
          );
        }
        try {
          await startAuth.api.changePassword({
            headers: getRequestHeaders(),
            body: {
              currentPassword: body.currentPassword,
              newPassword: body.newPassword,
              revokeOtherSessions: body.revokeOtherSessions ?? true,
            },
          });
          return Response.json({ ok: true });
        } catch {
          return Response.json(
            {
              error:
                "Unable to update the password. Check your current password or sign in again.",
            },
            { status: 400 },
          );
        }
      },
    },
  },
});
