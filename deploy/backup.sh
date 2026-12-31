#!/bin/sh
# Backs up and restores the database and the uploaded files. Runs in the
# "backup" container:
#   daily           one backup every 24 hours (default)
#   now             one backup at once
#   check           succeeds if the last backup is recent (health check)
#   restore <file>  replaces the database by a backup and
#                   brings back its files
set -eu
umask 077

dir=/backups
# Uploaded files never change. So one copy serves all backups that need it.
files=/files
copies="$dir/files"
database=gemeinde
restored=gemeinde_restored
day=1440
grace=120

recent() {
  [ -n "$(find "$dir" -name 'gemeinde-*.dump' -mmin "-$1" | head -n 1)" ]
}

# Copies new files. The time of a copy tells when its file was last in use.
copy_files() {
  mkdir -p "$copies"
  (cd "$files" && find . -type f ! -name '*.partial') | while read -r file; do
    if [ -f "$copies/$file" ]; then
      touch "$copies/$file"
      continue
    fi
    mkdir -p "$(dirname "$copies/$file")"
    # A file may be deleted meanwhile; then nobody misses its copy.
    if cp -p "$files/$file" "$copies/$file.partial"; then
      touch "$copies/$file.partial"
      mv "$copies/$file.partial" "$copies/$file"
    elif [ -f "$files/$file" ]; then
      echo "Datei nicht gesichert: $file" >&2
      return 1
    fi
  done
}

backup() {
  # Before and after the database, so that its backup misses neither a file
  # that is deleted meanwhile nor one that is new.
  if ! copy_files; then
    echo "Sicherung der Dateien fehlgeschlagen." >&2
    return 1
  fi
  partial="$dir/.partial.$$"
  target="$dir/gemeinde-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
  if ! pg_dump --format=custom --file="$partial" "$database" ||
    ! pg_restore --list "$partial" >/dev/null; then
    rm -f "$partial"
    echo "Sicherung fehlgeschlagen." >&2
    return 1
  fi
  if ! copy_files; then
    rm -f "$partial"
    echo "Sicherung der Dateien fehlgeschlagen." >&2
    return 1
  fi
  mv "$partial" "$target"
  echo "Sicherung erstellt: $(basename "$target")"
  # Only after a new backup, so that failures never use up the old ones.
  find "$dir" -name 'gemeinde-*.dump' -mmin "+$((BACKUP_KEEP_DAYS * day))" -delete
  # Files that were deleted stay as long as a backup that knows them.
  find "$copies" -type f -mmin "+$((BACKUP_KEEP_DAYS * day + grace))" -delete
}

daily() {
  trap 'exit 0' TERM INT
  while true; do
    recent "$day" || backup || true
    sleep 600 &
    wait $!
  done
}

query() {
  psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --dbname="$1" --command="$2"
}

# Prints what the backup brings back although it was deleted for good since.
returned() {
  query "$restored" "$2" | sort >/tmp/restored
  query "$database" "$2" | sort >/tmp/current
  comm -23 /tmp/restored /tmp/current | while IFS='|' read -r _ page; do
    echo "  $1: $APP_URL$page"
  done
}

knows_images() {
  [ -n "$(query "$1" "SELECT to_regclass('\"Image\"')")" ]
}

# Brings back the files of the backup. Surplus ones are removed by the
# application within a day.
restore_files() {
  if [ ! -d "$copies" ]; then
    echo "Es gibt keine gesicherten Dateien. Bilder fehlen nach der Wiederherstellung." >&2
    return
  fi
  cp -Rn "$copies/." "$files/"
  chown -R --reference="$files" "$files"
}

restore() {
  file="$dir/$(basename "$1")"
  if [ ! -f "$file" ]; then
    echo "Es gibt keine Sicherung $(basename "$1")." >&2
    exit 1
  fi
  users=$(query postgres "SELECT count(*) FROM pg_stat_activity WHERE datname = '$database'")
  if [ "$users" != 0 ]; then
    echo "Die Datenbank wird noch verwendet. Stoppe zuerst die Anwendung: docker compose stop app backup" >&2
    exit 1
  fi
  # The present database stays until the backup is restored completely.
  dropdb --if-exists "$restored"
  createdb "$restored"
  pg_restore --no-owner --exit-on-error --dbname="$restored" "$file"
  if [ -n "$(query "$database" "SELECT to_regclass('\"GuestRegistration\"')")" ]; then
    people='SELECT id, '"'/personen/'"' || id FROM "Person"'
    registrations='SELECT r.id, '"'/angebote/'"' || b."offerId" FROM "Registration" r JOIN "RegistrationBundle" b ON b.id = r."bundleId"'
    images='SELECT id, '"'/bilder?gruppe='"' || "groupId" || coalesce('"'&ordner='"' || "folderId", '"''"') FROM "Image"'
    list=$(
      returned Person "$people"
      returned Anmeldung "$registrations"
      if knows_images "$database" && knows_images "$restored"; then returned Bild "$images"; fi
    )
  else
    list="  Die bisherige Datenbank ist leer. Prüfe selbst, was seit der Sicherung gelöscht wurde."
  fi
  restore_files
  dropdb "$database"
  query postgres "ALTER DATABASE $restored RENAME TO $database"
  echo "Sicherung wiederhergestellt: $(basename "$file")"
  if [ -n "$list" ]; then
    echo "Seit der Sicherung endgültig gelöscht und jetzt wieder vorhanden. Lösche diese Daten erneut:"
    echo "$list"
  fi
}

case "${1:-daily}" in
daily) daily ;;
now) backup ;;
check) recent "$((day + grace))" ;;
restore) restore "${2:?Nenne die Sicherung, zum Beispiel: restore gemeinde-2027-01-31T020000Z.dump}" ;;
*)
  echo "Unbekannter Befehl: $1" >&2
  exit 1
  ;;
esac
