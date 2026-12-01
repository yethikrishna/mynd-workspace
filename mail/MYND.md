# Mynd Mail

Mynd Mail is a fork of [Redakt](https://trylle.com/stylessh/redakt) (MIT, Copyright (c) 2026 Alan Daniel and Redakt contributors). All upstream code and history are kept and the original LICENSE applies. Mynd Labs additions are also MIT.

## What this fork adds

- Sign in with Mynd ID (OpenID Connect, authorization code with PKCE): `apps/web/src/routes/api/auth/mynd.ts`.
- A mail provider that reads Mynd Mail through the Mynd Workspace API with a bearer token: `packages/core/src/mynd/provider.ts`.
- Session hook for Mynd users: `apps/web/src/server/auth.server.ts`, `packages/core/src/session-user.ts`, `packages/core/src/mail/accounts.ts`, `packages/core/src/mail/provider-factory.ts`.
- Build changes so the app runs on Cloudflare Pages (`apps/web/vite.config.mts`, `apps/web/shims/`).

No secrets are stored in this repository. Configuration comes from environment variables (see `.env.example`).

Live demo: https://mynd-mail-v2.pages.dev/mail (demo data). Mynd Labs: https://myndlabs.tech
