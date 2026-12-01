# TanStack Start migration

## Outcome

Replace Next.js completely with TanStack Start while preserving Redakt's current
URLs, product behavior, provider boundaries, and Railway deployment model.

The final application uses:

- TanStack Start with Vite and standard SSR
- TanStack Router file-based routes and nested layouts
- TanStack Query as the only server-state cache
- Start server functions for private application reads and writes
- Start server routes for external or file-oriented HTTP contracts
- StyleX and the existing component system without a visual redesign
- Nitro's Node output for Railway and Docker

React Server Components are out of scope. Next.js, `next/*` imports, Next route
conventions, Next cache APIs, and Next build artifacts must not remain after the
cutover.

## Progress

- Phases 0–7 are complete. TanStack Start is the only application runtime,
  router, SSR renderer, and build path. Next.js and its app tree, adapters,
  directives, dependencies, configuration, and artifacts are removed.
- All public, authenticated, mail, Focus, settings, auth, Gmail lifecycle, and
  external sync URLs now resolve through Start routes or server functions.
- Every SSR request creates its own Query client. Route loaders and components
  share Query options, the authenticated shell remains mounted across nested
  navigation, and mutations invalidate only the affected mailbox scope.
- Better Auth uses the TanStack cookie adapter. Demo and disposable sandbox
  sessions are request-scoped, sandbox redirects and pages are private/no-store,
  and protected endpoints still authenticate independently of UI route guards.
- The production Nitro build, Node server, and Docker image pass local smoke
  tests. Desktop and 390 px browser checks cover inbox, conversation, Focus, and
  settings routes without browser errors.
- Phase 8 is locally complete: 169 tests, lint, typecheck, Start production
  build, direct HTTP smoke tests, client-boundary scan, and Docker health pass.
  Exact-head CI and Railway staging validation begin after the migration PR is
  published; production release remains an explicit separate action.

## Decisions

- This is a complete replacement, not a permanently dual-framework app.
- The migration may keep temporary parallel build commands on the migration
  branch, but only TanStack Start ships.
- Existing browser URLs remain valid, including legacy mail redirects.
- Existing external endpoints keep their paths and HTTP behavior.
- Application-internal JSON endpoints become typed server functions where
  practical.
- Router owns matching, navigation, layouts, search parameters, and preloading.
- Query owns fetched data, freshness, mutation state, and invalidation.
- Railway remains the deployment target for Redakt. Stalwart remains separate.

## Current migration surface

The current app contains:

- 27 Next route handlers
- 21 page routes plus nested mail and settings layouts
- 82 files with a Next-specific import or directive
- 56 files with `"use client"`
- Better Auth with multi-session identity switching
- demo, Gmail, and hosted JMAP providers behind `MailProvider`
- a server-rendered account shell with folder counts, collections, domains,
  preferences, and AI settings
- account-scoped folder and thread URLs with URL-owned filters and search
- bounded persisted workspace tabs with eager prewarming
- a standalone Next Docker image deployed to Railway

The highest-risk boundary is not the JSX. It is the execution model. Next
Server Components are server-only by default, while TanStack Start route
loaders and components are isomorphic by default. Database, credential,
provider, mail, and AI modules must be fenced behind explicit server functions
or server routes before the page conversion is safe.

## Target structure

```text
src/
  router.tsx
  start.ts
  routes/
    __root.tsx
    index.tsx
    onboarding.tsx
    privacy.tsx
    terms.tsx
    _authenticated/
      route.tsx
      mail/
        route.tsx
        index.tsx
        $folder.tsx
        $folder/
          thread/$threadId.tsx
        a/$accountId/
          route.tsx
          $folder/
            route.tsx
            index.tsx
            thread/$threadId.tsx
          focus/
            route.tsx
            index.tsx
            thread/$threadId.tsx
        settings/
          route.tsx
          index.tsx
          account.tsx
          accounts.tsx
          ai.tsx
          appearance.tsx
          domain.tsx
          domains.tsx
          security.tsx
    api/
      auth/$.ts
      health.ts
      mail/attachments/$id.ts
      mail/accounts/google/complete.ts
      mail/sync/google-pubsub.ts
      mail/sync/renew.ts
  server/
    auth.functions.ts
    mail.functions.ts
    settings.functions.ts
    domains.functions.ts
    ai.functions.ts
    query-options.ts
```

The exact physical nesting may be adjusted if route generation exposes a name
collision. The URL contract and component nesting are fixed.

## Route mapping

| Current URL | TanStack route responsibility |
| --- | --- |
| `/` | Load the session and default account, then render login or redirect to mail |
| `/onboarding` | Preserve add-account search state and onboarding behavior |
| `/privacy`, `/terms` | Public SSR routes with route `head` metadata |
| `/mail` | Authenticated redirect to the default account inbox |
| `/mail/:folder` | Legacy redirect through the default account |
| `/mail/:folder/thread/:threadId` | Legacy thread redirect through the default account |
| `/mail/a/:accountId/:folder` | Account shell plus validated folder/search loader |
| `/mail/a/:accountId/:folder/thread/:threadId` | Account shell plus thread or draft query |
| `/mail/a/:accountId/focus` | Account shell plus Focus query and mutation state |
| `/mail/a/:accountId/focus/thread/:threadId` | Focus return path plus thread query |
| `/mail/settings/*` | Hosted-account shell plus nested settings layout |

The authenticated pathless layout checks navigation access. Every server
function and protected server route independently checks authentication and
account ownership. A route guard is not an API security boundary.

## Data and cache design

Create a fresh `QueryClient` inside `getRouter()` for every SSR request. Wire it
to `setupRouterSsrQueryIntegration`; do not add a second provider or manual
dehydration layer.

Router defaults:

- `defaultPreload: "intent"`
- `defaultPreloadDelay: 50`
- `defaultPreloadStaleTime: 0`
- `scrollRestoration: true`
- include the mail reading pane's scroll container in restoration selectors

`defaultPreloadStaleTime: 0` is deliberate. Router always delegates freshness
to Query instead of maintaining a second data cache.

Use shared `queryOptions` factories from both loaders and components. Query keys
must include every ownership and result dimension:

```text
session
mail-accounts
mail-account / accountId
mail-folder / accountId / folder / normalized search
mail-thread / accountId / threadId
folder-counts / accountId
collections / accountId
domains / user identity
preferences / user identity
ai-settings / user identity
focus / accountId / inputs
```

Never put secrets, tokens, message bodies, or attachment bytes in query keys.
Clear identity-scoped queries on sign-out or identity activation. Invalidate
the narrowest affected account keys after mutations; avoid global invalidation
unless the mutation truly changes the whole authenticated shell.

Critical route data uses loader `ensureQueryData` plus `useSuspenseQuery`, so
SSR output hydrates without a duplicate request. Secondary panels may stream
inside their own Suspense boundaries. Folder search values are validated once,
then reused in `loaderDeps` and query keys.

## Fast navigation contract

The current fast-path behavior is a migration requirement:

- Keep normal links as real, type-safe `<Link>` elements.
- Use render preloading for the bounded set of restored folder and thread tabs.
- Use intent preloading for ordinary folder, settings, and thread links.
- Start route-code and Query data preloading together.
- Preserve the 30-tab bound; do not warm unbounded mailbox history.
- Abort superseded pagination and search requests.
- Keep folder query state in the URL.
- Preserve nested-pane scroll positions and avoid full-shell remounts.

Acceptance criteria in a local production build:

- clicking an already warmed workspace tab causes no new data request before
  its cached content renders
- a warmed tab updates visible content within 100 ms on the test machine
- hydration does not repeat an SSR-completed query
- an uncached intent navigation has no serial route-chunk-then-data waterfall
- switching folder or account cannot commit a superseded response
- back/forward restores the correct route, search state, and scroll position

Production traces must be recorded separately from local results before the
migration is declared faster than the existing app.

## Server boundary conversion

Replace `next/headers` with Start request utilities inside per-request server
functions or handlers. Replace `nextCookies()` with Better Auth's
`tanstackStartCookies()` plugin, kept last in the plugin list. Mount Better Auth
at the existing `/api/auth/*` catch-all using `auth.handler(request)`.

Mark sensitive modules as server-only and verify the client bundle cannot
import them. This includes:

- auth and database initialization
- stored account, preferences, AI setting, and rate-limit repositories
- Gmail and Google credential clients
- Stalwart/JMAP clients
- mail provider resolution and sync
- encryption and secret access
- AI provider calls

Read server environment variables inside request-time handlers. Do not move
secrets to `VITE_*` variables or read them into shared module-level constants.

### Keep as raw server routes

These endpoints need stable HTTP semantics, external callers, redirects, or
binary responses:

- `/api/auth/*`
- `/api/health`
- `/api/mail/attachments/:id`
- `/api/mail/accounts/google/complete`
- `/api/mail/sync/google-pubsub`
- `/api/mail/sync/renew`

### Convert to server functions

Convert app-owned reads and mutations for:

- demo session creation and deletion
- profile and account deletion
- domains and DNS verification
- accounts and mailbox sync
- folder pages, thread details, counts, collections, recipients, and drafts
- sending mail
- Focus and Smart Compose
- account, password, session, preference, and AI settings

Keep status-specific domain errors as typed application errors. Where clients
currently depend on rate-limit headers or `AbortSignal`, preserve equivalent
typed metadata and cancellation behavior rather than flattening every result to
`success: boolean`.

## Migration phases

### 0. Freeze the contract and capture a baseline

- Record the route and endpoint inventories in tests.
- Run the existing unit, lint, type, and production-build gates.
- Capture authenticated production traces for folder changes, restored thread
  tabs, cold thread navigation, and account switching.
- Record direct-request behavior for auth, attachments, OAuth, Pub/Sub, cron,
  and health endpoints.

Exit gate: the baseline is reproducible and failures are separated into
pre-existing versus migration-introduced failures.

### 1. Add the Start build foundation

- Add Vite, its React plugin, Nitro, Start configuration, router factory, and
  generated route-tree handling.
- Configure StyleX for Vite without changing tokens or components.
- Add temporary `dev:start`, `build:start`, and `start:start` commands.
- Create the root document with `HeadContent`, `Scripts`, global CSS, theme
  bootstrap, input-modality tracking, and the skip link.
- Add per-request Query integration and router type registration.

Exit gate: a minimal Start route SSRs, hydrates, builds, emits no hydration
warning, and extracts StyleX CSS. The existing Next command remains usable only
as a parity reference on the migration branch.

### 2. Establish server and authentication boundaries

- Fence sensitive modules from the client graph.
- Convert session reads to Start request headers and cookies.
- Add `tanstackStartCookies()` without removing multi-session or the custom
  preserve-current-session plugin.
- Mount Better Auth at the existing catch-all path.
- Add the authenticated pathless layout and independent server-function auth.
- Verify demo sandbox cookies, identity activation, logout, session revocation,
  Google sign-in, and Gmail account linking.

Exit gate: two concurrent SSR requests cannot observe each other's session or
Query data, and direct anonymous server-function/server-route calls reveal no
private data.

### 3. Move stable HTTP contracts

- Port health, attachment download, Gmail completion, Pub/Sub, and renewal
  handlers to Start server routes.
- Preserve methods, status codes, redirects, content headers, authorization,
  cache policy, and request validation.
- Add boundary tests against serialized `Response` objects.

Exit gate: current external callers and health checks need no URL or payload
change.

### 4. Build layouts and public routes

- Port the root, login, onboarding, legal, mail, account, and settings layouts.
- Replace metadata exports with route `head` definitions.
- Replace Next redirects and not-found behavior with Router equivalents.
- Keep the account shell above folder/thread children so navigation does not
  rebuild authenticated chrome.
- Replace `next/image` with explicit image elements and stable dimensions.

Exit gate: every user-facing URL can be opened directly, refreshed, copied,
and reached with back/forward navigation.

### 5. Move mail reads to loaders and Query

- Create account-scoped query option factories.
- Port shell data, folder data, thread detail, Focus, and settings reads.
- Validate params and search values at route boundaries.
- Preserve parallel shell reads and start thread-detail work before secondary
  collection validation where safe.
- Replace `IntentPrefetchLink` with typed Router links and explicit render or
  intent preload policies.

Exit gate: SSR contains critical content, hydration performs no duplicate read,
and warmed restored tabs meet the fast-navigation contract.

### 6. Move mutations and remove internal fetch plumbing

- Convert compose, send, draft, collection, domain, preference, settings, and
  mailbox actions to validated server functions.
- Wrap them with Query mutations and narrow invalidation or optimistic updates.
- Preserve pending-send recovery, mutation errors, rate limiting, and aborts.
- Remove internal fetch helpers only after their final caller is migrated.

Exit gate: create, update, delete, send, and sync workflows survive a full
reload and never rely on stale component state to appear successful.

### 7. Perform the single framework cutover

- Make Start the canonical `dev`, `build`, and `start` commands.
- Remove the temporary Start command aliases.
- Remove `next`, `eslint-config-next`, `next.config.ts`, `next-env.d.ts`, the
  `app/` tree, Next Babel preset, all directives, and all `next/*` imports.
- Update TypeScript, Biome, ESLint, PostCSS, StyleX, Docker, Compose, README,
  self-hosting docs, and CI artifact paths.
- Generate the route tree through the plugin; do not hand-edit it.

Exit gate:

```sh
rg 'from "next|from '\''next|next/|NextRequest|NextResponse|use client|use server|\.next/|next\.config|next dev|next build|next start|next typegen|eslint-config-next' \
  --glob '!node_modules/**' --glob '!.output/**' \
  --glob '!docs/tanstack-start-migration.md' --glob '!AGENTS.md'
```

returns no framework residue, and the production container starts only the
TanStack/Nitro output.

### 8. Full verification and release

- Run unit tests, lint, typecheck, route generation, and the production build.
- Test demo mode and live-mode provider contracts.
- Exercise login, onboarding, identity switching, Gmail linking, folders,
  threads, drafts, send, attachments, collections, Focus, Smart Compose,
  settings, DNS verification, and logout.
- Test protected endpoints directly without cookies.
- Test two concurrent authenticated SSR requests for cache isolation.
- Run the production Docker image and verify `/api/health`.
- Deploy the exact commit to Railway staging and repeat smoke and performance
  checks before any production release.

Exit gate: local checks, exact-head CI, staging deployment, staging health, and
production readiness are reported as separate facts. Production is not changed
without an explicit release action.

## Completion checklist

- [x] No Next dependency, import, directive, config, build output, or runtime
- [x] All current browser URLs preserved
- [x] All external HTTP contracts preserved
- [ ] Better Auth multi-session and live Gmail flows verified in staging
- [x] Request-scoped Query client and identity-scoped cache cleanup verified
- [x] No private provider or database implementation in the client bundle
- [x] Restored-tab prewarming preserves the bounded warm-navigation path
- [x] Folder pagination race and abort behavior preserved
- [x] StyleX output and current layouts visually unchanged
- [x] Docker and Railway use the Nitro Node output
- [x] README, self-hosting docs, and CI describe the current runtime accurately
- [ ] Exact-head CI and Railway staging verified

## Rollback boundary

Do not ship a mixed runtime. Until the cutover commit, the existing Next build
is the comparison target. After the cutover, rollback means redeploying the
last known-good Next commit; it does not mean carrying a dormant Next server in
the TanStack image.
