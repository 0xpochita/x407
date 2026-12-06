#!/bin/sh
# Calls the scheduled epoch run of a deployment: solver in the Clearing window, keeper after the Payment phase, HCS log, ENS sync.
#   X407_APP_URL=https://x407-live.vercel.app CRON_SECRET=... scripts/cron-epoch.sh
# The secret is read from the environment and never printed. Needs CRON_SECRET set on the deployment too.
set -eu
: "${X407_APP_URL:?set X407_APP_URL}" "${CRON_SECRET:?set CRON_SECRET}"
curl -sS --fail-with-body -m 90 -w "\nHTTP %{http_code}\n" -X POST -H "Authorization: Bearer $CRON_SECRET" "$X407_APP_URL/api/cron/epoch"
