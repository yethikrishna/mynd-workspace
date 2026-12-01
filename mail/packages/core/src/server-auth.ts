import "server-only";

import { createRedaktAuth } from "./auth-core";

type RedaktAuth = ReturnType<typeof createRedaktAuth>;

type ServerAuthGlobals = typeof globalThis & {
  __redaktServerAuth?: RedaktAuth;
};

const serverAuthGlobals = globalThis as ServerAuthGlobals;

/**
 * Auth for server-to-server work that has no incoming request, such as
 * reading a mailbox token for a background job. It carries no cookie plugin,
 * so it can run outside TanStack Start. Request handlers keep using
 * `startAuth`, which forwards session cookies to the response.
 */
export function getServerAuth(): RedaktAuth {
  if (!("__redaktServerAuth" in serverAuthGlobals)) {
    serverAuthGlobals.__redaktServerAuth = createRedaktAuth();
  }
  return serverAuthGlobals.__redaktServerAuth ?? null;
}
