#!/usr/bin/env bash
# Installs the production setup from scratch, then backs up, damages and
# restores its database. Uses its own project, ports and volumes and removes
# them at the end. Needs Docker, curl and openssl.
set -euo pipefail

cd "$(dirname "$0")"
work=$(mktemp -d)
# Ports of a running installation stay free.
export COMPOSE_PROJECT_NAME=gemeindeplanung-smoke-test
export ENV_FILE="$work/.env" BACKUP_DIR="$work/backups"
export HTTP_PORT=18080 HTTPS_PORT=18443
password=$(openssl rand -hex 16)
cat >"$ENV_FILE" <<ENV
DOMAIN=localhost
POSTGRES_PASSWORD=$(openssl rand -hex 32)
APP_SECRET=$(openssl rand -hex 32)
APP_SECRET_PREVIOUS=
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
MAIL_FROM=planung@example.org
ADMIN_EMAIL=buero@example.org
ADMIN_PASSWORD=$password
ENV
mkdir "$BACKUP_DIR"

compose() { docker compose --env-file "$ENV_FILE" "$@"; }
finish() {
  status=$?
  if [ "$status" != 0 ]; then compose logs --no-color --tail 25 app migrate backup postgres || true; fi
  # The container writes the backups as root.
  compose run --rm --no-deps -T --entrypoint sh backup -c 'rm -rf /backups/*' >/dev/null 2>&1 || true
  compose --profile setup down --volumes --timeout 5 >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap finish EXIT

fail() {
  echo "FEHLER: $1" >&2
  exit 1
}
sql() {
  compose exec -T postgres psql -U gemeinde -d gemeinde -qtA -v ON_ERROR_STOP=1 -c "$1"
}
request() { curl --silent --insecure --max-time 10 "$@"; }
url="https://localhost:$HTTPS_PORT"

if [ "${1:-}" != --no-build ]; then compose build app; fi
compose run --rm -T setup
compose up --detach --wait --wait-timeout 120 --no-build

echo "Anwendung über den Proxy"
request --retry 10 --retry-delay 1 --retry-all-errors --fail "$url/health" | grep -q '"ok"' || fail "Statusabfrage"
request --fail "$url/" | grep -q '<div id="app"' || fail "Oberfläche"
login() {
  request --output /dev/null --write-out '%{http_code}' --header 'content-type: application/json' --data \
    "{\"email\":\"buero@example.org\",\"password\":\"$password\"}" "$url/api/auth/login"
}
[ "$(login)" = 201 ] || fail "Anmeldung"
compose exec -T app ffmpeg -version >/dev/null || fail "ffmpeg"
if compose exec -T app sh -c 'touch /app/x' 2>/dev/null; then fail "Image ist beschreibbar"; fi

echo "Startdaten nach einem Update"
bundle="FROM \"Bundle\" WHERE name = 'Gruppenleitung'"
sql "DELETE FROM \"BundleRevision\" WHERE \"bundleId\" IN (SELECT id $bundle); DELETE $bundle"
compose run --rm -T setup
[ "$(sql "SELECT count(*) $bundle")" = 1 ] || fail "Fehlendes Rollenbündel"

echo "Sicherung und Wiederherstellung"
person() { sql "INSERT INTO \"Person\" (id, \"firstName\", \"lastName\") VALUES ('$1', 'Test', '$1')"; }
person before
image() { compose exec -T app sh -c "mkdir -p /files/images/te && echo \"\$1\" >/files/images/te/$1.large.webp" ; }
images() { compose exec -T app sh -c 'cd /files/images/te && ls'; }
image test-before
sql "INSERT INTO \"Group\" (id, name, \"typeId\") SELECT 'team', 'Team', id FROM \"GroupType\" LIMIT 1"
sql "INSERT INTO \"ImageFolder\" (id, \"groupId\", name) VALUES ('fotos', 'team', 'Fotos')"
sql "INSERT INTO \"Image\" (id, \"groupId\", \"folderId\", name, width, height) VALUES ('test-before', 'team', 'fotos', 'Bild', 1, 1)"
compose exec -T backup sh /usr/local/bin/backup.sh now
file=$(compose exec -T backup sh -c 'ls -t /backups | head -n 1')
sql "DELETE FROM \"Person\" WHERE id = 'before'"
sql "DELETE FROM \"Image\""
compose exec -T app rm /files/images/te/test-before.large.webp
person after
restore() { compose run --rm --no-deps -T backup restore "$1" 2>&1; }
if restore "$file" >/dev/null; then fail "Wiederherstellung bei laufender Anwendung"; fi
[ "$(sql "SELECT count(*) FROM \"Person\" WHERE id = 'after'")" = 1 ] || fail "Abgelehnte Wiederherstellung ändert Daten"
compose stop app backup
if restore missing.dump >/dev/null; then fail "Fehlende Sicherung"; fi
output=$(restore "$file") || fail "Wiederherstellung: $output"
echo "$output"
grep -q '/personen/before' <<<"$output" || fail "Hinweis auf gelöschte Personen"
grep -q '/bilder?gruppe=team&ordner=fotos' <<<"$output" || fail "Hinweis auf gelöschte Bilder"
compose up --detach --wait --wait-timeout 120 --no-build
[ "$(sql "SELECT string_agg(id, ',') FROM \"Person\" WHERE id IN ('before', 'after')")" = before ] || fail "Wiederhergestellte Personen"
[ "$(images)" = test-before.large.webp ] || fail "Wiederhergestellte Bilder"
compose exec -T app sh -c 'touch /files/images/te/test-before.large.webp' || fail "Bilder gehören nicht der Anwendung"
request --retry 10 --retry-delay 1 --retry-all-errors --fail --output /dev/null "$url/health" || fail "Statusabfrage nach der Wiederherstellung"
[ "$(login)" = 201 ] || fail "Anmeldung nach der Wiederherstellung"
echo "Alle Prüfungen bestanden."
