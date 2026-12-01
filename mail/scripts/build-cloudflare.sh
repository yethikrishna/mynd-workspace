#!/usr/bin/env bash
# Cloudflare Pages build: nitro build, then bundle the server into _worker.js.
# The bundle step runs from /tmp so wrangler does not discover the repo-root
# wrangler.toml (which is the Pages project config and makes `wrangler deploy` refuse).
set -euo pipefail
pnpm build
SRV=apps/web/.output/server
node -e "const fs=require('fs');const j=JSON.parse(fs.readFileSync('$SRV/wrangler.json','utf8'));delete j.no_bundle;delete j.rules;delete j.assets;delete j.pages_build_output_dir;j.name='mynd-mail-v2';fs.writeFileSync('$SRV/wrangler.bundle.json',JSON.stringify(j,null,2))"
rm -rf /tmp/cf-server /tmp/cf-bundle
cp -r "$SRV" /tmp/cf-server
cd /tmp/cf-server
env -u CI -u CF_PAGES npx --yes wrangler@latest deploy --config wrangler.bundle.json --dry-run --outdir /tmp/cf-bundle
cd - >/dev/null
cp /tmp/cf-bundle/index.js apps/web/.output/public/_worker.js
echo "cloudflare build done"
