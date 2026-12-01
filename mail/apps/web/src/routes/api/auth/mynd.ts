import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";


const httpRedirect = (to: string) =>
  new Response(null, { status: 302, headers: { location: to } });

const ISS = "https://id.mynd.web.id";
const CLIENT = "redakt-mail";

const b64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const c of u) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const rnd = (n: number) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) =>
  b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export const Route = createFileRoute("/api/auth/mynd")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const redirect = url.origin + "/api/auth/mynd";
        const code = url.searchParams.get("code");
        if (url.searchParams.get("logout")) {
          deleteCookie("mynd_rk", { path: "/" });
          return httpRedirect(url.origin + "/");
        }
        if (!code) {
          const state = rnd(16);
          const ver = rnd(32);
          setCookie("mynd_pk", state + "." + ver, {
            httpOnly: true,
            sameSite: "lax",
            secure: true,
            path: "/",
            maxAge: 600,
          });
          const q = new URLSearchParams({
            client_id: CLIENT,
            redirect_uri: redirect,
            response_type: "code",
            scope: "openid email profile",
            state,
            nonce: rnd(8),
            code_challenge: await sha(ver),
            code_challenge_method: "S256",
          });
          return httpRedirect(ISS + "/authorize?" + q);
        }
        const [state, ver] = (getCookie("mynd_pk") ?? "").split(".");
        if (!state || state !== url.searchParams.get("state")) {
          return new Response("Sign-in expired. Try again.", { status: 400 });
        }
        const tr = await fetch(ISS + "/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: redirect,
            client_id: CLIENT,
            code_verifier: ver,
          }),
        });
        const t = (await tr.json()) as { access_token?: string };
        if (!t.access_token) return new Response("Sign-in failed.", { status: 400 });
        const ur = await fetch(ISS + "/userinfo", {
          headers: { authorization: "Bearer " + t.access_token },
        });
        const u = (await ur.json()) as { sub?: string; email?: string; name?: string };
        if (!u.sub) return new Response("Sign-in failed.", { status: 400 });
        const payload = btoa(
          JSON.stringify({
            tok: t.access_token,
            sub: u.sub,
            email: u.email,
            name: u.name,
            exp: Date.now() + 50 * 60 * 1000,
          }),
        )
          .replace(/\+/g, "-")
          .replace(/\//g, "_");
        setCookie("mynd_rk", payload, {
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/",
          maxAge: 3000,
        });
        deleteCookie("mynd_pk", { path: "/" });
        return httpRedirect(url.origin + "/mail");
      },
    },
  },
});
