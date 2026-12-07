#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

safe_log() {
  printf '[rcss-restore-bootstrap] %s\n' "$1"
}

valid_uuid() {
  [[ "$1" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$ ]]
}

for required_name in \
  RESTORE_JOB_ID \
  REPOSITORY_RUN_ID \
  TARGET_HOST \
  TARGET_PORT \
  TARGET_USERNAME \
  TARGET_PASSWORD \
  RESTORE_CALLBACK_URL \
  RESTORE_CALLBACK_TOKEN \
  RCLONE_CONFIG_ENCRYPTED \
  RCLONE_CONFIG_PASSWORD \
  RESTIC_REPOSITORY_PASSWORD \
  RCSS_RESTORE_AGENT_SCRIPT; do
  if [ -z "${!required_name:-}" ]; then
    safe_log 'missing required bootstrap input'
    exit 92
  fi
done

valid_uuid "$RESTORE_JOB_ID" || exit 64
[[ "$REPOSITORY_RUN_ID" =~ ^[A-Za-z0-9._-]{1,128}$ ]] || exit 64
[[ "$TARGET_HOST" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$ ]] || exit 64
[[ "$TARGET_PORT" =~ ^[0-9]{1,5}$ ]] || exit 64
[ "$TARGET_PORT" -ge 1 ] && [ "$TARGET_PORT" -le 65535 ] || exit 64
[[ "$TARGET_USERNAME" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || exit 64
[[ "$RESTORE_CALLBACK_URL" == 'https://backuplook.example.com/api/restores/status' ]] || exit 64
[[ "$RESTORE_CALLBACK_TOKEN" =~ ^[A-Za-z0-9_-]{43}$ ]] || exit 64

readonly WORK_ROOT="/work/restore-${RESTORE_JOB_ID}"
readonly PACKAGE_ROOT="${WORK_ROOT}/package"
readonly KNOWN_HOSTS="${WORK_ROOT}/known_hosts"
readonly ASKPASS="${WORK_ROOT}/ssh-askpass.sh"
readonly TARGET="${TARGET_USERNAME}@${TARGET_HOST}"

if [[ "$TARGET_PASSWORD" == *$'\n'* || "$TARGET_PASSWORD" == *$'\r'* ]]; then
  exit 64
fi

install -d -m 0700 "$WORK_ROOT" "$PACKAGE_ROOT/bin" "$PACKAGE_ROOT/credentials"

cat > "$ASKPASS" <<'ASKPASS'
#!/bin/sh
printf '%s\n' "${RCSS_TARGET_PASSWORD:?}"
ASKPASS
chmod 0700 "$ASKPASS"

printf '%s' "$RCSS_RESTORE_AGENT_SCRIPT" > "$PACKAGE_ROOT/restore-agent.sh"
chmod 0700 "$PACKAGE_ROOT/restore-agent.sh"
install -m 0555 /usr/local/bin/restic "$PACKAGE_ROOT/bin/restic"
install -m 0555 /usr/local/bin/rclone "$PACKAGE_ROOT/bin/rclone"

printf '%s' "$RESTORE_JOB_ID" > "$PACKAGE_ROOT/credentials/job-id"
printf '%s' "$REPOSITORY_RUN_ID" > "$PACKAGE_ROOT/credentials/repository-run-id"
printf '%s' "$RESTORE_CALLBACK_URL" > "$PACKAGE_ROOT/credentials/callback-url"
printf '%s' "$RESTORE_CALLBACK_TOKEN" > "$PACKAGE_ROOT/credentials/callback-token"
printf '%s' "$RCLONE_CONFIG_ENCRYPTED" > "$PACKAGE_ROOT/credentials/rclone.conf"
printf '%s' "$RCLONE_CONFIG_PASSWORD" > "$PACKAGE_ROOT/credentials/rclone-config.pass"
printf '%s' "$RESTIC_REPOSITORY_PASSWORD" > "$PACKAGE_ROOT/credentials/restic-repository.pass"
chmod 0400 "$PACKAGE_ROOT/credentials/"*

agent_sha256="$(sha256sum "$PACKAGE_ROOT/restore-agent.sh")"
agent_sha256="${agent_sha256%% *}"
jq -nc \
  --arg version '20260826-v1' \
  --arg sha256 "$agent_sha256" \
  '{version:$version,agentSha256:$sha256,containsSecrets:false,entrypoint:"restore-agent.sh"}' \
  > "$PACKAGE_ROOT/release.json"
chmod 0444 "$PACKAGE_ROOT/release.json"

export RCLONE_CONFIG="$PACKAGE_ROOT/credentials/rclone.conf"
export RCLONE_PASSWORD_COMMAND="cat $PACKAGE_ROOT/credentials/rclone-config.pass"
readonly RELEASE_ROOT='gdrive_rcss:VPS-Backup/restore-agent/releases/20260826-v1'
if rclone copyto --immutable "$PACKAGE_ROOT/restore-agent.sh" "${RELEASE_ROOT}/restore-agent.sh" \
  >/dev/null 2>&1 && \
  rclone copyto --immutable "$PACKAGE_ROOT/release.json" "${RELEASE_ROOT}/release.json" \
  >/dev/null 2>&1; then
  safe_log 'Google Drive code mirror is available'
else
  safe_log 'Google Drive code mirror was not updated; bootstrap will continue'
fi

cat > "$PACKAGE_ROOT/rcss-restore-agent.service" <<'UNIT'
[Unit]
Description=RCSS clean Ubuntu restore agent
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=root
Group=root
UMask=0077
ExecStart=/opt/rcss-restore-agent-v1/restore-agent.sh
WorkingDirectory=/var/lib/rcss-restore-agent
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=infinity
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
UNIT
chmod 0444 "$PACKAGE_ROOT/rcss-restore-agent.service"

export RCSS_TARGET_PASSWORD="$TARGET_PASSWORD"
export SSH_ASKPASS="$ASKPASS"
export SSH_ASKPASS_REQUIRE=force
export DISPLAY=rcss-restore

SSH_OPTIONS=(
  -p "$TARGET_PORT"
  -o BatchMode=no
  -o ConnectTimeout=15
  -o ConnectionAttempts=1
  -o KbdInteractiveAuthentication=no
  -o NumberOfPasswordPrompts=1
  -o PasswordAuthentication=yes
  -o PreferredAuthentications=password
  -o PubkeyAuthentication=no
  -o StrictHostKeyChecking=accept-new
  -o "UserKnownHostsFile=${KNOWN_HOSTS}"
  -o LogLevel=ERROR
)

if ! nc -z -w 12 "$TARGET_HOST" "$TARGET_PORT" >/dev/null 2>&1; then
  safe_log 'target connection timed out'
  exit 80
fi

if ! ssh "${SSH_OPTIONS[@]}" "$TARGET" \
  "test -r /etc/os-release && grep -q '^ID=ubuntu$' /etc/os-release" \
  </dev/null >/dev/null 2>&1; then
  safe_log 'target authentication or Ubuntu preflight failed'
  exit 82
fi

if [ "$TARGET_USERNAME" != root ]; then
  if ! printf '%s\n' "$TARGET_PASSWORD" | ssh "${SSH_OPTIONS[@]}" "$TARGET" \
    "sudo -S -p '' /usr/bin/true" >/dev/null 2>&1; then
    safe_log 'target account does not provide sudo access'
    exit 83
  fi
fi

readonly REMOTE_INSTALL="set -eu; if [ -e /opt/rcss-restore-agent-v1 ] || [ -e /etc/systemd/system/rcss-restore-agent.service ]; then exit 73; fi; export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; apt-get install -y -qq ca-certificates curl jq netcat-openbsd tar util-linux; install -d -m 0700 /opt/rcss-restore-agent-v1 /var/lib/rcss-restore-agent; tar -xpf - -C /opt/rcss-restore-agent-v1; install -m 0444 /opt/rcss-restore-agent-v1/rcss-restore-agent.service /etc/systemd/system/rcss-restore-agent.service; systemctl daemon-reload; systemctl start --no-block rcss-restore-agent.service"

set +e
if [ "$TARGET_USERNAME" = root ]; then
  tar -C "$PACKAGE_ROOT" -cpf - . | \
    ssh "${SSH_OPTIONS[@]}" "$TARGET" "/bin/bash -c '$REMOTE_INSTALL'" \
      >/dev/null 2>&1
  install_status=$?
else
  {
    printf '%s\n' "$TARGET_PASSWORD"
    tar -C "$PACKAGE_ROOT" -cpf - .
  } | ssh "${SSH_OPTIONS[@]}" "$TARGET" \
    "sudo -S -p '' /bin/bash -c '$REMOTE_INSTALL'" >/dev/null 2>&1
  install_status=$?
fi
set -e

unset RCSS_TARGET_PASSWORD TARGET_PASSWORD

if [ "$install_status" -ne 0 ]; then
  if [ "$install_status" -eq 73 ]; then
    safe_log 'target already contains a restore agent installation'
    exit 84
  fi
  safe_log 'agent installation failed'
  exit 85
fi

safe_log "agent installed job=${RESTORE_JOB_ID}"

