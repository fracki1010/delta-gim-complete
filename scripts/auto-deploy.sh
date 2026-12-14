#!/usr/bin/env bash
# Auto-deploy for the delta-gim production server. Run by cron on the server.
#
# Flow for each new commit on origin/main:
#   1. Fast-forward the checkout (the server copy is a git clone).
#   2. Gate: build the backend `test` stage, which runs the full suite.
#   3. Deploy the API and wait for its healthcheck.
#   4. If the API is not healthy, roll back to the previous commit.
#   5. Rebuild the web container only when front-end or deploy files changed.
#
# A commit that fails the gate is remembered and not retried until a newer
# commit arrives. Secrets stay in the untracked `.env`, which is never reset.
set -euo pipefail

REPO="${REPO:-$HOME/delta-gim}"
STATE_DIR="$HOME/.delta-gim-deploy"
API_CONTAINER="delta-gim-api-1"
COMPOSE=(docker compose -f docker-compose.prod.yml)

log() { printf '%s %s\n' "$(date -Is)" "$*"; }

mkdir -p "$STATE_DIR"
cd "$REPO"

# One run at a time. A second cron tick exits quietly.
exec 9>"$STATE_DIR/lock"
flock -n 9 || { log "another deploy is running; skipping"; exit 0; }

git fetch --quiet origin main
PREV="$(git rev-parse HEAD)"
NEW="$(git rev-parse origin/main)"

if [ "$PREV" = "$NEW" ]; then
  exit 0
fi

if [ -f "$STATE_DIR/failed" ] && [ "$(cat "$STATE_DIR/failed")" = "$NEW" ]; then
  exit 0
fi

log "deploying $NEW (running $PREV)"
git merge --ff-only --quiet origin/main

rollback() {
  log "ROLLBACK to $PREV: $1"
  git reset --hard --quiet "$PREV"
  "${COMPOSE[@]}" up -d --build api
  echo "$NEW" > "$STATE_DIR/failed"
  exit 1
}

# Gate: the whole backend suite runs inside the `test` stage.
if ! docker build --target test -f delta-gim-backend/Dockerfile -t delta-gim-test . ; then
  log "tests failed for $NEW; keeping the running version $PREV"
  git reset --hard --quiet "$PREV"
  echo "$NEW" > "$STATE_DIR/failed"
  exit 1
fi

"${COMPOSE[@]}" up -d --build api

status="none"
for _ in $(seq 1 36); do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$API_CONTAINER" 2>/dev/null || echo none)"
  [ "$status" = "healthy" ] && break
  sleep 5
done
[ "$status" = "healthy" ] || rollback "api status is $status"

if git diff --name-only "$PREV" "$NEW" | grep -qE '^(delta-gim-front-end/|deploy/|package(-lock)?\.json)'; then
  log "front-end or deploy files changed; rebuilding web"
  "${COMPOSE[@]}" up -d --build web || log "web rebuild failed; API stays on $NEW"
fi

rm -f "$STATE_DIR/failed"
log "deployed $NEW, api healthy"
