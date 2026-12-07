#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

readonly INSTALL_ROOT='/opt/rcss-restore-agent-v1'
readonly CREDENTIALS_ROOT="${INSTALL_ROOT}/credentials"
readonly STATE_ROOT='/var/lib/rcss-restore-agent'
readonly RESTIC_BIN="${INSTALL_ROOT}/bin/restic"
readonly RCLONE_BIN="${INSTALL_ROOT}/bin/rclone"
readonly REPOSITORY_ROOT='gdrive_rcss:VPS-Backup/vps-host/restic'
readonly REST_SERVER='http://127.0.0.1:8733/'
readonly AGENT_VERSION='20260826-v1'

JOB_ID=''
REPOSITORY_RUN_ID=''
CALLBACK_URL=''
CALLBACK_TOKEN=''
CURRENT_PHASE='accepted'
SERVICES_RESTORED=0
SERVICES_FAILED=0
SETTINGS_SKIPPED=0
RCLONE_PID=''
TERMINAL_SENT=0

safe_log() {
  printf '[rcss-restore-agent] %s\n' "$1"
}

read_credential() {
  tr -d '\r\n' < "${CREDENTIALS_ROOT}/$1"
}

valid_uuid() {
  [[ "$1" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$ ]]
}

post_status() {
  local event="$1"
  local phase="$2"
  local error_code="${3:-}"
  local payload
  payload="$(jq -nc \
    --arg jobId "$JOB_ID" \
    --arg event "$event" \
    --arg phase "$phase" \
    --arg agentVersion "$AGENT_VERSION" \
    --arg safeErrorCode "$error_code" \
    --argjson servicesRestored "$SERVICES_RESTORED" \
    --argjson servicesFailed "$SERVICES_FAILED" \
    --argjson settingsSkipped "$SETTINGS_SKIPPED" \
    '{jobId:$jobId,event:$event,phase:$phase,agentVersion:$agentVersion,servicesRestored:$servicesRestored,servicesFailed:$servicesFailed,settingsSkipped:$settingsSkipped,safeErrorCode:(if $safeErrorCode == "" then null else $safeErrorCode end)}')"
  {
    printf 'silent\n'
    printf 'show-error\n'
    printf 'fail\n'
    printf 'connect-timeout = 8\n'
    printf 'max-time = 20\n'
    printf 'retry = 2\n'
    printf 'retry-delay = 1\n'
    printf 'request = "POST"\n'
    printf 'url = "%s"\n' "$CALLBACK_URL"
    printf 'header = "Authorization: Bearer %s"\n' "$CALLBACK_TOKEN"
    printf 'header = "Content-Type: application/json"\n'
  } | curl --config - --data-binary "$payload" >/dev/null 2>&1 || true
}

set_phase() {
  CURRENT_PHASE="$1"
  safe_log "phase=${CURRENT_PHASE}"
  post_status phase "$CURRENT_PHASE"
}

fail_restore() {
  local code="$1"
  trap - ERR
  TERMINAL_SENT=1
  safe_log "failed code=${code} phase=${CURRENT_PHASE}"
  post_status failed "$CURRENT_PHASE" "$code"
  exit 1
}

unexpected_error() {
  if [ "$TERMINAL_SENT" -eq 0 ] && [ -n "$JOB_ID" ]; then
    TERMINAL_SENT=1
    safe_log "failed code=RESTORE_INTERNAL phase=${CURRENT_PHASE}"
    post_status failed "$CURRENT_PHASE" RESTORE_INTERNAL
  fi
  exit 1
}

cleanup_runtime() {
  if [ -n "$RCLONE_PID" ] && kill -0 "$RCLONE_PID" 2>/dev/null; then
    kill "$RCLONE_PID" 2>/dev/null || true
    wait "$RCLONE_PID" 2>/dev/null || true
  fi
}

trap unexpected_error ERR
trap cleanup_runtime EXIT

for required_file in \
  job-id \
  repository-run-id \
  callback-url \
  callback-token \
  rclone.conf \
  rclone-config.pass \
  restic-repository.pass; do
  [ -s "${CREDENTIALS_ROOT}/${required_file}" ] || exit 78
done

JOB_ID="$(read_credential job-id)"
REPOSITORY_RUN_ID="$(read_credential repository-run-id)"
CALLBACK_URL="$(read_credential callback-url)"
CALLBACK_TOKEN="$(read_credential callback-token)"
valid_uuid "$JOB_ID" || exit 64
[[ "$REPOSITORY_RUN_ID" =~ ^[A-Za-z0-9._-]{1,128}$ ]] || exit 64
[[ "$CALLBACK_URL" == 'https://backuplook.example.com/api/restores/status' ]] || exit 64
[[ "$CALLBACK_TOKEN" =~ ^[A-Za-z0-9_-]{43}$ ]] || exit 64

install -d -m 0700 "$STATE_ROOT" "$STATE_ROOT/cache" "$STATE_ROOT/database-dumps"
exec 9> "$STATE_ROOT/restore.lock"
flock -n 9 || fail_restore RESTORE_INTERNAL

if [ "$(id -u)" -ne 0 ] || [ ! -r /etc/os-release ] || ! grep -q '^ID=ubuntu$' /etc/os-release; then
  fail_restore RESTORE_TARGET_NOT_CLEAN
fi
if [ "$(df -Pk / | awk 'NR==2 {print $4}')" -lt 5242880 ]; then
  fail_restore RESTORE_TARGET_NOT_CLEAN
fi

post_status started accepted

set_phase repository
export RCLONE_CONFIG="${CREDENTIALS_ROOT}/rclone.conf"
export RCLONE_PASSWORD_COMMAND="cat ${CREDENTIALS_ROOT}/rclone-config.pass"
export RESTIC_PASSWORD_FILE="${CREDENTIALS_ROOT}/restic-repository.pass"
export RESTIC_CACHE_DIR="${STATE_ROOT}/cache"

"$RCLONE_BIN" serve restic \
  --addr=127.0.0.1:8733 \
  --read-only \
  --cache-objects=false \
  --log-level=ERROR \
  "$REPOSITORY_ROOT" &
RCLONE_PID=$!

repository_ready=0
for _ in {1..100}; do
  if nc -z 127.0.0.1 8733 >/dev/null 2>&1; then
    repository_ready=1
    break
  fi
  sleep 0.1
done
[ "$repository_ready" -eq 1 ] || fail_restore RESTORE_REPOSITORY_UNAVAILABLE

RESTIC=("$RESTIC_BIN" --no-lock -r "rest:${REST_SERVER}" -o rest.connections=2)
SNAPSHOTS_FILE="${STATE_ROOT}/snapshots-${JOB_ID}.json"
if ! "${RESTIC[@]}" snapshots --tag "run=${REPOSITORY_RUN_ID}" --json > "$SNAPSHOTS_FILE"; then
  fail_restore RESTORE_REPOSITORY_UNAVAILABLE
fi
if ! jq -e 'length > 0' "$SNAPSHOTS_FILE" >/dev/null; then
  fail_restore RESTORE_SNAPSHOT_MISSING
fi

snapshot_for_component() {
  local component="$1"
  jq -r --arg component "component=${component}" \
    '[.[] | select((.tags // []) | index($component))] | sort_by(.time) | last | .id // empty' \
    "$SNAPSHOTS_FILE"
}

set_phase system_settings
ROOT_SNAPSHOT="$(snapshot_for_component root-filesystem)"
[ -n "$ROOT_SNAPSHOT" ] || fail_restore RESTORE_SNAPSHOT_MISSING

PROTECTED_EXCLUDES=(
  --exclude='./boot'
  --exclude='./etc/fstab'
  --exclude='./etc/crypttab'
  --exclude='./etc/machine-id'
  --exclude='./etc/hostname'
  --exclude='./etc/hosts'
  --exclude='./etc/resolv.conf'
  --exclude='./etc/netplan'
  --exclude='./etc/network'
  --exclude='./etc/NetworkManager'
  --exclude='./etc/ssh'
  --exclude='./etc/cloud'
  --exclude='./etc/apt'
  --exclude='./etc/passwd'
  --exclude='./etc/shadow'
  --exclude='./etc/group'
  --exclude='./etc/gshadow'
  --exclude='./etc/sudoers'
  --exclude='./etc/sudoers.d'
  --exclude='./etc/systemd/system/rcss-restore-agent.service'
  --exclude='./var/lib/cloud'
  --exclude='./var/lib/apt'
  --exclude='./var/lib/dpkg'
  --exclude='./var/lib/systemd'
  --exclude='./var/lib/docker'
  --exclude='./var/lib/containerd'
  --exclude='./var/lib/postgresql'
  --exclude='./var/lib/mysql'
  --exclude='./var/lib/snapd'
)
SETTINGS_SKIPPED=20

set +e
"${RESTIC[@]}" dump "$ROOT_SNAPSHOT" system/root-filesystem.tar | \
  tar -xpf - -C / "${PROTECTED_EXCLUDES[@]}" \
    ./opt ./srv ./usr/local ./home ./root ./var/www ./var/lib ./etc
settings_status=$?
set -e
if [ "$settings_status" -ne 0 ]; then
  SETTINGS_SKIPPED=$((SETTINGS_SKIPPED + 1))
  post_status setting_skipped system_settings
fi

for database_component in \
  database-postgresql-host \
  database-postgresql-secondhand-shop \
  database-postgresql-ra2bit-crm \
  database-postgresql-pikpak \
  database-mysql-1panel; do
  database_snapshot="$(snapshot_for_component "$database_component")"
  [ -n "$database_snapshot" ] || continue
  case "$database_component" in
    database-postgresql-host) database_path='databases/postgresql-host/cluster.sql' ;;
    database-postgresql-secondhand-shop) database_path='databases/postgresql-secondhand-shop/cluster.sql' ;;
    database-postgresql-ra2bit-crm) database_path='databases/postgresql-ra2bit-crm/cluster.sql' ;;
    database-postgresql-pikpak) database_path='databases/postgresql-pikpak/cluster.sql' ;;
    database-mysql-1panel) database_path='databases/mysql-1panel/all-databases.sql' ;;
  esac
  database_target="${STATE_ROOT}/database-dumps/${database_component}.sql"
  if ! "${RESTIC[@]}" dump "$database_snapshot" "$database_path" > "$database_target"; then
    SETTINGS_SKIPPED=$((SETTINGS_SKIPPED + 1))
  fi
  chmod 0400 "$database_target" 2>/dev/null || true
done

set_phase docker
export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq || fail_restore RESTORE_DOCKER_FAILED
  if ! apt-get install -y -qq docker.io docker-compose-v2; then
    apt-get install -y -qq docker.io docker-compose || fail_restore RESTORE_DOCKER_FAILED
  fi
fi
systemctl enable --now docker >/dev/null 2>&1 || fail_restore RESTORE_DOCKER_FAILED

while IFS=$'\t' read -r snapshot_id component; do
  [ -n "$snapshot_id" ] && [ -n "$component" ] || continue
  if [[ "$component" == docker-images-batch-* ]]; then
    batch="${component#docker-images-batch-}"
    if ! "${RESTIC[@]}" dump "$snapshot_id" "docker-images/batch-${batch}.tar" | docker load >/dev/null; then
      fail_restore RESTORE_DOCKER_FAILED
    fi
  fi
done < <(jq -r --arg run "run=${REPOSITORY_RUN_ID}" '
  .[]
  | select((.tags // []) | index($run))
  | . as $snapshot
  | (($snapshot.tags // [])[] | select(startswith("component=")) | sub("^component="; "")) as $component
  | select($component | startswith("docker-images-batch-"))
  | [$snapshot.id, $component] | @tsv
' "$SNAPSHOTS_FILE")

while IFS=$'\t' read -r snapshot_id component; do
  [ -n "$snapshot_id" ] && [ -n "$component" ] || continue
  volume="${component#docker-volume-}"
  [[ "$volume" =~ ^[A-Za-z0-9_.-]+$ ]] || fail_restore RESTORE_DOCKER_FAILED
  docker volume inspect "$volume" >/dev/null 2>&1 || docker volume create "$volume" >/dev/null
  mountpoint="$(docker volume inspect --format '{{.Mountpoint}}' "$volume")"
  case "$mountpoint" in
    /var/lib/docker/volumes/*/_data) ;;
    *) fail_restore RESTORE_DOCKER_FAILED ;;
  esac
  if ! "${RESTIC[@]}" dump "$snapshot_id" "docker-volumes/${volume}.tar" | \
    tar -xpf - -C "$mountpoint"; then
    fail_restore RESTORE_DOCKER_FAILED
  fi
done < <(jq -r --arg run "run=${REPOSITORY_RUN_ID}" '
  .[]
  | select((.tags // []) | index($run))
  | . as $snapshot
  | (($snapshot.tags // [])[] | select(startswith("component=docker-volume-")) | sub("^component="; "")) as $component
  | [$snapshot.id, $component] | @tsv
' "$SNAPSHOTS_FILE")

set_phase services
systemctl daemon-reload || SETTINGS_SKIPPED=$((SETTINGS_SKIPPED + 1))

while IFS= read -r unit_path; do
  unit="$(basename "$unit_path")"
  case "$unit" in
    rcss-restore-agent.service|rcss-vps-gd-backup.service|ssh.service|sshd.service) continue ;;
  esac
  if systemctl enable --now "$unit" >/dev/null 2>&1; then
    SERVICES_RESTORED=$((SERVICES_RESTORED + 1))
  else
    SERVICES_FAILED=$((SERVICES_FAILED + 1))
    post_status service_failed services RESTORE_SERVICE_FAILED
  fi
done < <(find /etc/systemd/system -maxdepth 1 -type f -name '*.service' -print 2>/dev/null | sort)

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  fail_restore RESTORE_DOCKER_FAILED
fi

while IFS= read -r compose_file; do
  if "${COMPOSE[@]}" -f "$compose_file" up -d >/dev/null 2>&1; then
    SERVICES_RESTORED=$((SERVICES_RESTORED + 1))
  else
    SERVICES_FAILED=$((SERVICES_FAILED + 1))
    post_status service_failed services RESTORE_SERVICE_FAILED
  fi
done < <(find /opt /srv /root /home -maxdepth 6 -type f \
  \( -name compose.yml -o -name compose.yaml -o -name docker-compose.yml -o -name docker-compose.yaml \) \
  -print 2>/dev/null | sort -u)

CURRENT_PHASE=completed
TERMINAL_SENT=1
if [ "$SERVICES_FAILED" -gt 0 ] || [ "$SETTINGS_SKIPPED" -gt 20 ]; then
  safe_log "partial services=${SERVICES_RESTORED} failed=${SERVICES_FAILED} settings_skipped=${SETTINGS_SKIPPED}"
  post_status partial completed
else
  safe_log "succeeded services=${SERVICES_RESTORED} settings_skipped=${SETTINGS_SKIPPED}"
  post_status succeeded completed
fi

