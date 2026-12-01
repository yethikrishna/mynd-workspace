import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import {
  getUserPreferences,
  updateUserPreferences,
} from "@redakt/core/data/preferences";
import { parseUserPreferencesPatch } from "@redakt/core/preferences";
import { getStartSessionUser } from "@/src/server/auth.server";

const themeCookie = "redakt_theme";

function unauthorized() {
  return Response.json(
    { error: "Your session has expired. Sign in again." },
    { status: 401 },
  );
}

export const Route = createFileRoute("/api/settings/preferences")({
  server: {
    handlers: {
      GET: async () => {
        const user = await getStartSessionUser();
        return user
          ? Response.json({ preferences: await getUserPreferences(user) })
          : unauthorized();
      },
      PATCH: async ({ request }) => {
        const user = await getStartSessionUser();
        if (!user) return unauthorized();
        try {
          const patch = parseUserPreferencesPatch(await request.json());
          const preferences = await updateUserPreferences(user, patch);
          if (patch.theme) {
            setCookie(themeCookie, preferences.theme, {
              httpOnly: false,
              sameSite: "lax",
              path: "/",
              maxAge: 60 * 60 * 24 * 365,
            });
          }
          return Response.json({ preferences });
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Unable to save this preference.",
            },
            { status: 400 },
          );
        }
      },
    },
  },
});
