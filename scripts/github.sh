#!/usr/bin/env bash
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
if [[ ! -e openenv.json ]]; then
  openenv init --sensitive .env.local
fi
if ! openenv has .env.local BETTER_AUTH_SECRET; then
  openssl rand -hex 32 | openenv set .env.local BETTER_AUTH_SECRET --stdin
fi
if ! openenv has .env.local BETTER_AUTH_URL; then
  openenv set .env.local BETTER_AUTH_URL http://localhost:3000
fi
echo 'Register a GitHub App at https://github.com/settings/apps/new'
echo 'Homepage http://localhost:3000'
echo 'Callback http://localhost:3000/api/auth/callback/github'
echo 'Turn off Webhook Active. Grant Contents read, Issues read/write, Email addresses read.'
echo 'Install on your account and select the repositories to include.'
read -rsp 'GitHub App Client ID (hidden) > ' client
echo
[[ "$client" == Iv* ]] || { echo "Use a GitHub App client ID beginning with Iv, not a classic OAuth App or numeric ID."; exit 1; }
read -rsp 'GitHub App Client Secret (hidden) > ' secret
echo
[[ -n "$secret" ]] || exit 1
printf '%s' "$client" | openenv set .env.local GITHUB_CLIENT_ID --stdin
printf '%s' "$secret" | openenv set .env.local GITHUB_CLIENT_SECRET --stdin
unset client secret
echo 'Restart with openenv exec .env.local -- npm run dev'
