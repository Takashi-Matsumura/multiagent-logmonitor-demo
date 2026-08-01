#!/bin/sh
# 監視対象サーバの構成インベントリを収集し、ログ監視AIの /api/inventory へ送信する。
# cron での定期実行を想定 (例: 1日1回)。POSIX sh のみに依存 (coreutils, curl, dpkg/rpm/apk)。
#
# 使い方:
#   INGEST_URL=https://logmonitor.example.com INGEST_TOKEN=xxxx ./collect-inventory.sh
#
# crontab 例 (毎日 03:00 に実行):
#   0 3 * * * INGEST_URL=https://logmonitor.example.com INGEST_TOKEN=xxxx /path/to/collect-inventory.sh >> /var/log/collect-inventory.log 2>&1

set -eu

INGEST_URL="${INGEST_URL:-http://localhost:3000}"
INGEST_TOKEN="${INGEST_TOKEN:-}"
HOSTNAME_OVERRIDE="${HOSTNAME_OVERRIDE:-$(hostname)}"

TMPFILE="$(mktemp)"
trap 'rm -f "$TMPFILE"' EXIT

# --- OS情報 ---
OS_ID="unknown"
OS_VERSION_ID=""
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  OS_ID="${ID:-unknown}"
  OS_VERSION_ID="${VERSION_ID:-}"
fi
KERNEL="$(uname -r)"

# --- パッケージ一覧 ---
packages_json() {
  if command -v dpkg-query >/dev/null 2>&1; then
    dpkg-query -W -f='{"name":"${Package}","version":"${Version}"},\n' 2>/dev/null | sed '$ s/,$//'
  elif command -v rpm >/dev/null 2>&1; then
    rpm -qa --qf '{"name":"%{NAME}","version":"%{VERSION}-%{RELEASE}"},\n' 2>/dev/null | sed '$ s/,$//'
  elif command -v apk >/dev/null 2>&1; then
    apk info -v 2>/dev/null | sed -E 's/^(.*)-([0-9][^-]*-r[0-9]+)$/{"name":"\1","version":"\2"},/' | sed '$ s/,$//'
  fi
}

# --- 待受ポート ---
listening_json() {
  if command -v ss >/dev/null 2>&1; then
    ss -tlnp 2>/dev/null | awk 'NR>1 {print $1, $4, $NF}' | while read -r proto addr proc; do
      port="${addr##*:}"
      procname=$(echo "$proc" | sed -n 's/.*"\([^"]*\)".*/\1/p')
      [ -z "$procname" ] && procname="unknown"
      printf '{"proto":"%s","port":%s,"process":"%s"},\n' "$(echo "$proto" | tr '[:upper:]' '[:lower:]')" "$port" "$procname"
    done | sed '$ s/,$//'
  fi
}

{
  printf '{"host":"%s","os":{"id":"%s","version_id":"%s","kernel":"%s"},"packages":[\n' \
    "$HOSTNAME_OVERRIDE" "$OS_ID" "$OS_VERSION_ID" "$KERNEL"
  packages_json
  printf '],"listening":[\n'
  listening_json
  printf '],"collected_at":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$TMPFILE"

if [ -n "$INGEST_TOKEN" ]; then
  AUTH_HEADER="Authorization: Bearer $INGEST_TOKEN"
else
  AUTH_HEADER="X-No-Auth: 1"
fi

curl -sS -X POST "$INGEST_URL/api/inventory" \
  -H "Content-Type: application/json" \
  -H "$AUTH_HEADER" \
  --data-binary @"$TMPFILE"
echo
