# Trylle deployment workflows

`workflows/railway.yml` validates every pull request without deploying it.
Every push to `main` is validated and then deploys the exact commit to
Railway's `staging` environment.

Production is release-only. Trylle CI does not currently dispatch GitHub's
`release` event, so a production run uses the supported tag-push event and then
requires a matching published, non-prerelease Trylle release before it can
deploy. Create the release with a new `v*` tag, such as `v0.1.0`; pushing that
tag without creating the release fails closed.

For urgent hotfixes, the workflow also exposes a manual dispatch. That
break-glass path deploys production only when it is dispatched from `main`, and
it still runs the same build validation before deployment.

Before pushing a change, run the same application gate locally:

```sh
pnpm install --frozen-lockfile
pnpm build
```

The workflow requires two repository Actions secrets:

- `RAILWAY_STAGING_TOKEN`: a Railway project token scoped to the `staging`
  environment.
- `RAILWAY_PRODUCTION_TOKEN`: a Railway project token scoped to the
  `production` environment.

Use Railway project tokens, not an account or workspace token. Project tokens
limit each workflow to one environment. Store the values in Trylle's encrypted
Actions secret store and never commit them to this repository.

The deploy job uploads the checked-out source with the Railway CLI, waits for
the deployment and its configured `/api/health` check to succeed, and prints
the Railway build and runtime logs if the release fails.

## Stalwart on OVH

`workflows/stalwart.yml` is a separate, manual-only production workflow. It can
run only from `main` and supports two operations:

- `check` reports the running container image and health without changing it.
- `update` accepts only the Stalwart `v0.16` release line, creates offline
  archives of both named volumes, recreates the service, waits for health, and
  verifies the public HTTPS and mail ports.

The workflow requires these repository Actions secrets:

- `OVH_STALWART_SSH_KEY_B64`: the dedicated, restricted CI private key encoded
  as a single-line base64 value.
- `OVH_STALWART_KNOWN_HOSTS_B64`: the pinned OVH SSH host-key entry encoded as
  a single-line base64 value.

Base64 is transport encoding, not encryption; both values must remain in
Trylle's encrypted Actions secret store. The matching public key on OVH is
forced through `/usr/local/sbin/redakt-stalwart-deploy` and cannot start an
interactive shell or execute arbitrary commands.
