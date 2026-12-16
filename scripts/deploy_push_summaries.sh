#!/usr/bin/env bash
set -euo pipefail
umask 077
bundle=$1
target=$2
root=/opt/a-esthetic-mobile
service=a-esthetic-mobile.service
worker=a-esthetic-push-batches.service
worker_unit=/etc/systemd/system/$worker
dropin_dir=/etc/systemd/system/$service.d
dropin=$dropin_dir/notification-batching.conf
env_file=$root/mobile.env
backups=$root/remediation-rollbacks
install -d -m 0700 "$backups"
exec 9>"$backups/release.lock"
flock -n 9
systemctl is-active --quiet "$service"
test -f "$env_file" && test ! -L "$env_file"
test ! -e "$worker_unit" && test ! -e "$dropin"
if grep -Eq '^([[:space:]]*export[[:space:]]+)?PUSH_BATCH_ENABLED=' "$env_file"; then
  echo 'Unexpected existing push batching configuration.'
  exit 1
fi
book_status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' https://book.a-esthetic.de/verwaltung/api/push-summaries/)
test "$book_status" = 403
snapshot=$(mktemp -d "$backups/push-batches.XXXXXXXX")

while read -r old new path; do
  [[ "$path" == p0_app/* && "$path" != *..* && ! -L "$root/$path" ]]
  test "$(sha256sum "$bundle/files/$path" | cut -d' ' -f1)" = "$new"
  if [[ "$old" == absent ]]; then
    test ! -e "$root/$path" || { echo "Unexpected existing file: $path"; exit 1; }
  else
    test -f "$root/$path"
    actual=$(sha256sum "$root/$path" | cut -d' ' -f1)
    if [[ "$actual" != "$old" ]]; then
      echo "Unexpected live baseline: $path ($actual)"
      exit 1
    fi
    mkdir -p "$snapshot/files/$(dirname "$path")"
    cp -a "$root/$path" "$snapshot/files/$path"
  fi
done < "$bundle/manifest"
cp "$bundle/manifest" "$snapshot/manifest"

cutover=0
enabled=0
rollback() {
  result=$?
  if (( result != 0 && cutover )); then
    if (( enabled )); then
      # Queue entries may already exist. Keep the compatible source and worker
      # available to drain them while new pushes return to immediate delivery.
      rm -f -- "$dropin"
      systemctl daemon-reload
      systemctl restart "$service"
      echo 'Batch queueing disabled; existing entries can drain.'
    else
      systemctl disable --now "$worker" >/dev/null 2>&1 || true
      rm -f -- "$worker_unit" "$dropin"
      systemctl daemon-reload
      while read -r old new path; do
        if [[ "$old" == absent ]]; then rm -f -- "$root/$path"
        else cp -a "$snapshot/files/$path" "$root/$path"
        fi
      done < "$snapshot/manifest"
      systemctl restart "$service"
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
systemctl stop "$service"
while read -r old new path; do
  mkdir -p "$(dirname "$root/$path")"
  if [[ "$old" == absent ]]; then
    install -m 0644 "$bundle/files/$path" "$root/$path"
  else
    cp "$bundle/files/$path" "$root/$path"
  fi
done < "$snapshot/manifest"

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
systemctl start "$service"

check_api() {
  local code bridge_code
  for attempt in {1..12}; do
    code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' https://app.a-esthetic.de/api/mobile/notifications/push-summaries/ || true)
    bridge_code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' https://esthetic.smarbiz.sbs/api/mobile/notifications/push-summaries/ || true)
    if [[ "$code" == 401 && "$bridge_code" == 401 ]] && systemctl is-active --quiet "$service"; then return 0; fi
    sleep 2
  done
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

install -d -m 0755 "$dropin_dir"
printf '[Service]\nEnvironment=PUSH_BATCH_ENABLED=1\n' > "$snapshot/batching.conf"
install -m 0644 "$snapshot/batching.conf" "$dropin"
enabled=1
systemctl daemon-reload
systemctl restart "$service"
check_api
systemctl is-active --quiet "$worker"
trap - EXIT
echo "ESTHETIC_PUSH_SUMMARY_DEPLOYED=$target"
echo 'P0_APP_0011_APPLIED WORKER_ACTIVE QUEUEING_ENABLED'
