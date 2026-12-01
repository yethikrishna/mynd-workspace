# Redakt for iOS

A native SwiftUI client for the Redakt inbox. It talks to the web app's
`/api` routes over the same cookie session the browser uses, so any Redakt
deployment is a backend. Liquid Glass is used for the floating bar, round
actions, chips, and the primary call to action on iOS 26; iOS 18 gets a
material fallback with the web's hairline ring.

## Layout

| Path | What it is |
| --- | --- |
| `project.yml` | [XcodeGen](https://github.com/yonaskolb/XcodeGen) spec. The `.xcodeproj` is generated and gitignored. |
| `Packages/RedaktKit` | Models mirroring `@redakt/core/mail/types`, the API client, server presets, formatting. Foundation only, so `swift test` runs on the Mac. |
| `Redakt/App` | App entry, session model, mail store and list models, shared chrome state. |
| `Redakt/Design` | Theme tokens (the web palette converted from oklch), Inter, glass and button styles, icons, avatar, folder mark. |
| `Redakt/Features` | Sign in, shell (drawer, bottom bar), inbox list, thread reader, placeholders, settings. |
| `Redakt/Resources` | Asset catalog, Inter font files. |

## Run it

```bash
brew install xcodegen
cd apps/ios
xcodegen generate
open Redakt.xcodeproj
```

Pick the `Redakt` scheme and run on a simulator. Debug builds default to
`http://localhost:3000`, which is `pnpm dev` from the repository root in demo
mode. The sign-in form prefills the demo login.

On a phone, `localhost` is the phone. Either use the debug server menu on
the sign-in screen (top right) to pick the public demo or type a URL, or
build with the LAN setting so the phone reaches the Mac:

```bash
pnpm --filter @redakt/web dev --host   # bind the dev server to the LAN
xcodebuild -project Redakt.xcodeproj -scheme Redakt \
  -destination 'id=<device udid>' -allowProvisioningUpdates \
  DEVELOPMENT_TEAM=<team id> REDAKT_LAN_DEMO_URL=http://$(scutil --get LocalHostName).local:3000 build
```

Release builds default to `https://redakt.app`.

## Tests

```bash
cd apps/ios/Packages/RedaktKit && swift test
xcodebuild -project Redakt.xcodeproj -scheme Redakt -destination 'platform=iOS Simulator,name=iPhone 17' test
```

## Server surface used

- `GET /api/me`, `POST /api/auth/demo`, `POST /api/auth/sign-in/email`, `POST /api/auth/sign-out`
- `GET /api/mail/shell?account=` (added for native clients: accounts, folder counts, collections in one call)
- `GET /api/mail/threads`, `GET /api/mail/threads/:id`, `PATCH /api/mail/threads/:id`
- `GET /api/mail/attachments/:id`

## Scope

Version one reads mail: folders, collections, thread list with swipe
actions, the thread reader with attachments, account switching. Focus,
Search, and Compose keep their place in the bar and open designed
placeholders until they land.
