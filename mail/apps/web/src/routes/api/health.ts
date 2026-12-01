import { areGoogleCtasEnabled, isDemoMode } from "@redakt/core/env";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Liveness, plus the two public facts a sign-in screen needs before anyone
 * is signed in: whether this server runs the demo, and whether it offers
 * Google. Both are already visible on the web sign-in page.
 */
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          {
            demoMode: isDemoMode(),
            googleEnabled: areGoogleCtasEnabled(),
            status: "ok",
          },
          {
            headers: {
              "Cache-Control": "no-store",
            },
          }
        ),
    },
  },
});
