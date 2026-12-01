import { createFileRoute } from "@tanstack/react-router";
import { startAuth } from "@/src/server/auth.server";

async function handleAuthRequest({ request }: { request: Request }) {
  if (!startAuth) return new Response("Demo mode", { status: 404 });
  return startAuth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handleAuthRequest,
      POST: handleAuthRequest,
    },
  },
});
