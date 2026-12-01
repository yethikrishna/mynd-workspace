# Railway infrastructure

The desired Railway project is defined in `railway.ts`.

Apply it only in the Railway workspace named `Redakt`. The similarly available
`My Projects` workspace is not a deployment target for this repository.

The project contains `production` and `staging` environments. Each environment
has an isolated Postgres instance and volume. Staging runs in demo mode at
`https://redakt-staging.up.railway.app`; production runs at
`https://redakt.app` and connects to Stalwart at `https://mail.redakt.app`.

Common commands:

```bash
railway config plan
railway config apply
node scripts/railway-deploy.mjs
```

Secrets do not belong in this file. Set `BETTER_AUTH_SECRET`,
`REDAKT_ENCRYPTION_KEYS`, `STALWART_ADMIN_USER`, and `STALWART_ADMIN_SECRET`
directly on the production service after the corresponding systems are ready.
Use a stored-data key that is different from the authentication secret. The IaC
definition uses `preserve()` for these variables so later config applies do not
delete them.

The Docker image contains the versioned migrations in `lib/db/migrations`.
Railway runs `node scripts/migrate.mjs` against the private Postgres service
before starting a new application release.

The repository is hosted on Trylle, so continuous deployment should use a
Trylle Action with environment-scoped Railway project tokens stored as
`RAILWAY_STAGING_TOKEN` and `RAILWAY_PRODUCTION_TOKEN`. Main deploys staging;
production is available only through a manual workflow dispatch. Railway's
GitHub source integration is intentionally not configured here.
