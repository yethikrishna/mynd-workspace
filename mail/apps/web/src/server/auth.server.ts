import {
  getCookie,
  getRequestHeaders,
  setCookie,
} from "@tanstack/react-start/server";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { createRedaktAuth } from "@redakt/core/auth-core";
import {
  createDemoSandboxId,
  DEMO_COOKIE,
  isDemoSandboxId,
} from "@redakt/core/demo/session-cookie";
import { ensureDemoSandboxUser, findDemoUser } from "@redakt/core/demo/store";
import { isDemoMode, isDemoSandboxMode } from "@redakt/core/env";
import type { SessionUser } from "@redakt/core/session-user";

export const startAuth = createRedaktAuth(tanstackStartCookies());

export async function getStartSessionUser(): Promise<SessionUser | null> {
  const mynd = getCookie("mynd_rk");
  if (mynd) {
    try {
      const s = JSON.parse(atob(mynd.replace(/-/g, "+").replace(/_/g, "/")));
      if (s.tok && s.sub && s.exp > Date.now()) {
        return {
          id: "mynd:" + s.sub,
          name: s.name || s.email,
          email: s.email,
          image: null,
          accessToken: s.tok,
        };
      }
    } catch {}
  }
  if (isDemoMode()) {
    let id = getCookie(DEMO_COOKIE);
    if (!id && isDemoSandboxMode()) {
      id = createDemoSandboxId();
      setCookie(DEMO_COOKIE, id, {
        httpOnly: true,
        sameSite: "lax",
        secure: getRequestHeaders().get("x-forwarded-proto") === "https",
        path: "/",
      });
    }
    if (!id) return null;

    const user =
      isDemoSandboxMode() && isDemoSandboxId(id)
        ? ensureDemoSandboxUser(id)
        : findDemoUser(id);
    if (!user) return null;

    return { id: user.id, name: user.name, email: user.email, image: null };
  }

  if (!startAuth) return null;

  const session = await startAuth.api.getSession({
    headers: getRequestHeaders(),
  });
  if (!session?.user) return null;

  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image,
  };
}
