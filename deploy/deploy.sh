#!/usr/bin/env bash
# Deploys one image tag of the stack on the VPS, run by the Prod workflow:
#
#   IMAGE_TAG=sha-1a2b3c4 GHCR_USER=... GHCR_TOKEN=... bash ~/nextunelk/deploy.sh
#
# 1. backs up the database (the server migrates it on start),
# 2. pulls and starts the new images,
# 3. waits for both containers to report healthy,
# 4. if they don't, puts the previous tag back and fails.
# The tag that is live is kept in .deployed-tag, so a later run can roll back to it.
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$HOME/nextunelk}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-180}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"

cd "$APP_DIR"

# The tag to go back to if the new release fails. Before the first tracked
# deploy there is none, so keep whatever is running under a local tag.
if [ -f .deployed-tag ]; then
  previous="$(cat .deployed-tag)"
else
  previous=rollback
  for name in nextunelk-server nextunelk-client; do
    if image="$(docker inspect -f '{{.Config.Image}}' "$name" 2>/dev/null)"; then
      docker tag "$(docker inspect -f '{{.Image}}' "$name")" "${image%:*}:rollback"
    else
      previous=""
    fi
  done
fi
echo "Deploying $IMAGE_TAG (rollback target: ${previous:-none})"

if [ -n "${GHCR_TOKEN:-}" ]; then
  echo "$GHCR_TOKEN" | docker login ghcr.io -u "${GHCR_USER:?GHCR_USER is required with GHCR_TOKEN}" --password-stdin >/dev/null
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
fi

backup() {
  if ! docker ps --format '{{.Names}}' | grep -qx nextunelk-db; then
    echo "No running database yet, skipping the backup."
    return
  fi
  mkdir -p "$BACKUP_DIR"
  local file
  file="$BACKUP_DIR/pre-deploy_${IMAGE_TAG}_$(date +%Y%m%d_%H%M%S).sql.gz"
  # The database container knows its own user and database name.
  if ! docker exec nextunelk-db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip >"$file"; then
    rm -f "$file"
    echo "The database backup failed, so nothing was deployed."
    exit 1
  fi
  echo "Database backed up to $file ($(du -h "$file" | cut -f1))."
  # Keep the ten newest pre-deploy backups; backup.sh keeps the scheduled ones.
  find "$BACKUP_DIR" -maxdepth 1 -name 'pre-deploy_*.sql.gz' -printf '%T@ %p\n' | sort -rn | tail -n +11 | cut -d' ' -f2- | xargs -r -d '\n' rm -f
}

healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) name status
  for name in nextunelk-server nextunelk-client; do
    while true; do
      status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$name" 2>/dev/null || echo missing)"
      case "$status" in
        healthy) echo "$name is healthy."; break ;;
        running) echo "$name is running (it has no health check)."; break ;;
        unhealthy | exited | dead | missing) echo "$name is $status."; return 1 ;;
      esac
      if [ $SECONDS -ge $deadline ]; then
        echo "$name is still $status after ${HEALTH_TIMEOUT}s."
        return 1
      fi
      sleep 3
    done
  done
}

start() {
  # A local rollback tag isn't in the registry, so there's nothing to pull.
  [ "$1" = rollback ] || IMAGE_TAG="$1" docker compose pull --quiet server client
  IMAGE_TAG="$1" docker compose up -d --remove-orphans
}

backup
start "$IMAGE_TAG"

if healthy; then
  echo "$IMAGE_TAG" >.deployed-tag
  docker image prune -f >/dev/null
  echo "Deployed $IMAGE_TAG."
  exit 0
fi

echo "The new release is not healthy. Recent logs:"
docker compose logs --tail=80 server client || true
if [ -n "$previous" ] && [ "$previous" != "$IMAGE_TAG" ]; then
  echo "Rolling back to $previous."
  start "$previous"
  healthy && echo "Rolled back to $previous." || echo "The previous release is not healthy either; check the server."
fi
exit 1
