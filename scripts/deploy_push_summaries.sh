#!/usr/bin/env bash
set -euo pipefail
umask 077
bundle=$1
target=$2
root=/opt/a-esthetic-mobile
service=a-esthetic-mobile.service
app_root=$root/releases/daf287f613b62c87d385fe7356c8a040ebbdf204
app_service=aesthetic-native-app-daf287f613.service
worker=a-esthetic-push-batches.service
worker_unit=/etc/systemd/system/$worker
dropin_dir=/etc/systemd/system/$service.d
dropin=$dropin_dir/notification-batching.conf
app_dropin_dir=/etc/systemd/system/$app_service.d
app_dropin=$app_dropin_dir/notification-batching.conf
env_file=$root/mobile.env
backups=$root/remediation-rollbacks
install -d -m 0700 "$backups"
exec 9>"$backups/release.lock"
flock -n 9
systemctl is-active --quiet "$service"
systemctl is-active --quiet "$app_service"
mobile_pid=$(systemctl show "$service" --property=MainPID --value)
app_pid=$(systemctl show "$app_service" --property=MainPID --value)
test "$(readlink "/proc/$mobile_pid/cwd")" = "$root"
test "$(readlink "/proc/$app_pid/cwd")" = "$app_root"
systemctl show "$app_service" --property=ExecStart --value | grep -q '127.0.0.1:8773'
test -f "$env_file" && test ! -L "$env_file"
test ! -e "$worker_unit" && test ! -e "$dropin" && test ! -e "$app_dropin"
if grep -Eq '^([[:space:]]*export[[:space:]]+)?PUSH_BATCH_ENABLED=' "$env_file"; then
  echo 'Unexpected existing push batching configuration.'
  exit 1
fi
book_status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' https://book.a-esthetic.de/verwaltung/api/push-summaries/)
test "$book_status" = 403
snapshot=$(mktemp -d "$backups/push-batches.XXXXXXXX")

same_database() {
  "$root/venv/bin/python" - "$mobile_pid" "$app_pid" <<'PY'
from pathlib import Path
import json
import subprocess
import sys

def database(pid):
    proc = Path(f"/proc/{pid}")
    env = dict(entry.split(b"=", 1) for entry in (proc / "environ").read_bytes().split(b"\0") if b"=" in entry)
    env.setdefault(b"DJANGO_SETTINGS_MODULE", b"config.settings")
    code = """
from django.conf import settings
from pathlib import Path
import json
db = settings.DATABASES["default"]
if db["ENGINE"] == "django.db.backends.sqlite3":
    identity = Path(db["NAME"]).resolve(strict=True).stat()
    print(json.dumps([db["ENGINE"], identity.st_dev, identity.st_ino]))
else:
    print(json.dumps([db["ENGINE"], db.get("HOST"), db.get("PORT"), db["NAME"]]))
"""
    output = subprocess.check_output([sys.executable, "-c", code], cwd=(proc / "cwd").resolve(), env=env)
    return json.loads(output)

assert database(sys.argv[1]) == database(sys.argv[2]), "The two Esthetic API services do not share the notification database"
PY
}
same_database

preflight_source() {
  local base=$1 live=$2 old new path actual
  mkdir -p "$snapshot/$base"
  while read -r old new path; do
  [[ "$path" == p0_app/* && "$path" != *..* && ! -L "$live/$path" ]]
  test "$(sha256sum "$bundle/$base/files/$path" | cut -d' ' -f1)" = "$new"
  if [[ "$old" == absent ]]; then
    test ! -e "$live/$path" || { echo "Unexpected existing $base file: $path"; exit 1; }
  else
    test -f "$live/$path"
    actual=$(sha256sum "$live/$path" | cut -d' ' -f1)
    if [[ "$actual" != "$old" ]]; then
      echo "Unexpected $base baseline: $path ($actual)"
      exit 1
    fi
    mkdir -p "$snapshot/$base/files/$(dirname "$path")"
    cp -a "$live/$path" "$snapshot/$base/files/$path"
  fi
  done < "$bundle/$base/manifest"
  cp "$bundle/$base/manifest" "$snapshot/$base/manifest"
}
preflight_source mobile "$root"
preflight_source app "$app_root"

restore_source() {
  local base=$1 live=$2 old new path
  while read -r old new path; do
    if [[ "$old" == absent ]]; then rm -f -- "$live/$path"
    else cp -a "$snapshot/$base/files/$path" "$live/$path"
    fi
  done < "$snapshot/$base/manifest"
}

cutover=0
enabled=0
rollback() {
  result=$?
  if (( result != 0 && cutover )); then
    if (( enabled )); then
      # Queue entries may already exist. Keep the compatible source and worker
      # available to drain them while new pushes return to immediate delivery.
      rm -f -- "$dropin" "$app_dropin"
      systemctl daemon-reload
      systemctl restart "$service" "$app_service"
      echo 'Batch queueing disabled; existing entries can drain.'
    else
      systemctl disable --now "$worker" >/dev/null 2>&1 || true
      rm -f -- "$worker_unit" "$dropin" "$app_dropin"
      systemctl daemon-reload
      restore_source mobile "$root"
      restore_source app "$app_root"
      systemctl restart "$service" "$app_service"
      echo 'Esthetic API source restored; additive schema retained.'
    fi
  fi
  exit "$result"
}
trap rollback EXIT

set -a
source "$env_file"
set +a
cd "$root"
python=$root/venv/bin/python
user=$(systemctl show "$service" --property=User --value)
group=$(systemctl show "$service" --property=Group --value)
[[ "$user" =~ ^[a-zA-Z0-9_-]*$ && "$group" =~ ^[a-zA-Z0-9_-]*$ ]]

cutover=1
systemctl stop "$service" "$app_service"
install_source() {
  local base=$1 live=$2 old new path
  while read -r old new path; do
    mkdir -p "$(dirname "$live/$path")"
    if [[ "$old" == absent ]]; then
      install -m 0644 "$bundle/$base/files/$path" "$live/$path"
    else
      cp "$bundle/$base/files/$path" "$live/$path"
    fi
  done < "$snapshot/$base/manifest"
}
install_source mobile "$root"
install_source app "$app_root"

"$python" manage.py shell >> "$snapshot/validation.log" 2>&1 <<'PY'
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
executor = MigrationExecutor(connection)
plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
assert all(not backwards and (item.app_label, item.name) == ("p0_app", "0011_notification_push_batches")
           for item, backwards in plan)
PY
"$python" manage.py migrate p0_app 0011_notification_push_batches --noinput
"$python" manage.py check
systemctl start "$service" "$app_service"

check_api() {
  local code bridge_code local_code
  for attempt in {1..12}; do
    code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' https://app.a-esthetic.de/api/mobile/notifications/push-summaries/ || true)
    bridge_code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' https://esthetic.smarbiz.sbs/api/mobile/notifications/push-summaries/ || true)
    if [[ "$code" == 401 && "$bridge_code" == 401 ]] &&
      systemctl is-active --quiet "$service" && systemctl is-active --quiet "$app_service"; then return 0; fi
    sleep 2
  done
  local_code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' -H 'Host: app.a-esthetic.de' http://127.0.0.1:8770/api/mobile/notifications/push-summaries/ || true)
  echo "ESTHETIC_SUMMARY_HTTP app=$code legacy=$bridge_code origin=$local_code"
  echo "ESTHETIC_API_SERVICE=$(systemctl is-active "$service")"
  return 1
}
check_api

{
  printf '[Unit]\nDescription=A+ Esthetic notification batch worker\nAfter=%s\n\n[Service]\n' "$service"
  if [[ -n "$user" ]]; then printf 'User=%s\n' "$user"; fi
  if [[ -n "$group" ]]; then printf 'Group=%s\n' "$group"; fi
  printf 'WorkingDirectory=%s\nEnvironmentFile=%s\n' "$root" "$env_file"
  printf 'ExecStart=%s %s/manage.py run_push_batch_worker\nRestart=always\nRestartSec=2\n' "$python" "$root"
  printf '\n[Install]\nWantedBy=multi-user.target\n'
} > "$snapshot/worker.service"
install -m 0644 "$snapshot/worker.service" "$worker_unit"
systemctl daemon-reload
systemctl enable --now "$worker"
sleep 3
systemctl is-active --quiet "$worker"
test "$(systemctl show "$worker" --property=NRestarts --value)" = 0
"$python" manage.py shell -c 'from p0_app.ops_models import AppNotification; assert not AppNotification.objects.filter(push_state__in=["queued", "ready"]).exists()'

install -d -m 0755 "$dropin_dir" "$app_dropin_dir"
printf '[Service]\nEnvironment=PUSH_BATCH_ENABLED=1\n' > "$snapshot/batching.conf"
install -m 0644 "$snapshot/batching.conf" "$dropin"
install -m 0644 "$snapshot/batching.conf" "$app_dropin"
enabled=1
systemctl daemon-reload
systemctl restart "$service" "$app_service"
check_api
systemctl is-active --quiet "$worker"
for active in "$service" "$app_service"; do
  pid=$(systemctl show "$active" --property=MainPID --value)
  grep -azFxq 'PUSH_BATCH_ENABLED=1' "/proc/$pid/environ"
done
trap - EXIT
echo "ESTHETIC_PUSH_SUMMARY_DEPLOYED=$target"
echo 'P0_APP_0011_APPLIED WORKER_ACTIVE QUEUEING_ENABLED'
