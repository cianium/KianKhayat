#!/usr/bin/env bash
# First install and operations for this project only. Never touch other stacks.
set -Eeuo pipefail
umask 077
base=/srv/kian-studio
project=kian-studio
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
envfile="$base/config/studio.env"
state="$base/private/installed-sha"
fail(){ printf 'NO-GO: %s\n' "$*" >&2; exit 1; }
need(){ command -v "$1" >/dev/null || fail "Missing $1"; }
[[ $EUID == 0 ]] || fail 'Run as root using sudo after reviewing script.'
for cmd in docker git curl flock ss awk stat df install grep free python3 sha256sum; do need "$cmd"; done
docker compose version >/dev/null || fail 'Docker Compose v2 required'
sha=$(git -C "$repo" rev-parse HEAD)
[[ $sha =~ ^[a-f0-9]{40}$ ]] || fail 'Invalid checkout SHA'
export STUDIO_ENV_FILE="$envfile" STUDIO_IMAGE="kian-studio:$sha" STUDIO_RELEASE_SHA="$sha"
compose(){ docker compose --project-name "$project" --project-directory "$repo/studio" --env-file "$envfile" -f "$repo/studio/compose.yaml" "$@"; }
gate(){
 [[ -z $(git -C "$repo" status --porcelain --untracked-files=no) ]] || fail 'Tracked checkout has modifications'
 # No host Node installation required; gate runs in a disposable container.
 docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges --memory 128m \
  -v "$repo/studio/deploy/release-gate.mjs:/gate.mjs:ro" node:24-bookworm-slim node /gate.mjs "$sha"
}
resources(){
 local avail disk
 avail=$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)
 disk=$(df -Pk "$base" | awk 'END{print $4}')
 printf 'MemAvailable KiB: %s; free disk KiB: %s\n' "$avail" "$disk"
 [[ $avail =~ ^[0-9]+$ && $avail -ge 1048576 ]] || fail 'Need at least 1 GiB available RAM for runtime installation'
 [[ $disk =~ ^[0-9]+$ && $disk -ge 4194304 ]] || fail 'Need at least 4 GiB free disk for installation'
}
check_env(){
 [[ -f $envfile && ! -L $envfile && $(stat -c '%u:%a' "$envfile") == '0:600' ]] || fail "Create root-owned mode-600 $envfile"
 # No arbitrary port/database override: fixed Compose layout and private volume.
 if grep -Eq '^[[:space:]]*(PORT|STUDIO_DB|NODE_OPTIONS|STUDIO_IMAGE|STUDIO_ENV_FILE|STUDIO_RELEASE_SHA)[[:space:]]*=' "$envfile"; then fail 'Reserved runtime settings must not be in studio.env'; fi
}
installed(){
 local expected=${1:-$sha}
 check_env
 [[ -f $state && $(cat "$state") == "$expected" ]] || fail 'Use the exact installed checkout; updates require separate reviewed migration'
}
probe(){ compose exec -T studio node /app/healthcheck.mjs --full; }
backup(){
 installed "${1:-$sha}"
 local stamp container destination node_hash
 stamp=$(date -u +%Y%m%dT%H%M%SZ)-$$
 destination="$base/private/backups/$stamp"
 compose exec -T studio node -e "require('node:fs').mkdirSync('/data/backups',{recursive:true,mode:448})"
 compose exec -T studio node /app/backup.mjs create "/data/backups/$stamp"
 compose exec -T studio node /app/backup.mjs verify "/data/backups/$stamp"
 container=$(compose ps -q studio); [[ -n $container ]] || fail 'Studio not running'
 install -d -m 700 "$destination"
 docker cp "$container:/data/backups/$stamp/." "$destination/"
 chmod 600 "$destination/studio.sqlite" "$destination/manifest.json"
 (cd "$destination"; node_hash=$(python3 -c 'import json; print(json.load(open("manifest.json"))["sha256"])'); printf '%s  studio.sqlite\n' "$node_hash" | sha256sum -c -)
 printf 'Backup verified: %s\n' "$destination"
}
case "${1:-preflight}" in
 preflight)
  printf '=== KIAN STUDIO READ-ONLY PREFLIGHT ===\n'
  printf 'Checkout: %s\n' "$sha"
  cat /etc/os-release | grep -E '^(PRETTY_NAME|VERSION_ID)=' || true
  free -m; df -h / /var/lib/docker 2>/dev/null || true
  docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
  ss -ltn | grep -E ':(80|443|8085)[[:space:]]' || true
  printf 'Existing Kian state: '; if [[ -f $state ]]; then cat "$state"; else echo none; fi
  printf 'No changes made. Check DNS, TLS and Nginx separately.\n'
 ;;
 init-config)
  install -d -m 700 "$base/config" "$base/private" "$base/private/backups" "$base/private/bundles"
  if [[ ! -e $envfile ]]; then install -m 600 "$repo/studio/.env.example" "$envfile"; fi
  check_env
  printf 'Edit securely: sudoedit %s\n' "$envfile"
 ;;
 install)
  [[ ${2:-} == --confirm-new-install ]] || fail 'Explicit --confirm-new-install required'
  check_env; resources
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  [[ ! -e $state ]] || fail 'Existing installation: use reviewed update procedure'
  if docker volume inspect "${project}_studio-data" >/dev/null 2>&1 || [[ -n $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]]; then fail 'Existing Kian volume/container; do not overwrite or reset'; fi
  if ss -H -ltn 'sport = :8085' | grep -q .; then fail 'Port 8085 already occupied'; fi
  gate
  docker build --label "org.opencontainers.image.revision=$sha" -t "$STUDIO_IMAGE" -f "$repo/studio/Dockerfile" "$repo"
  # Validate actual configuration without printing credentials.
  compose config --quiet
  compose run --rm --no-deps --pull never studio node --input-type=module -e "import {configuration} from '/app/config.mjs'; configuration();"
  compose up -d --no-build --pull never
  ready=0
  for i in $(seq 1 30); do if probe; then ready=1; break; fi; sleep 2; done
  [[ $ready == 1 ]] || fail 'Runtime probe failed; inspect own container; no DNS/Nginx changes made'
  printf '%s\n' "$sha" > "$state"
  printf 'STUDIO_LOOPBACK_READY; not publicly released. Import next.\n'
 ;;
 update)
  [[ ${2:-} == --confirm-update ]] || fail 'Explicit --confirm-update required'
  check_env; resources
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  [[ -f $state && ! -L $state ]] || fail 'No installed state; use new-install procedure'
  oldsha=$(cat "$state"); [[ $oldsha =~ ^[a-f0-9]{40}$ && $oldsha != "$sha" ]] || fail 'Invalid or already installed revision'
  oldimage="kian-studio:$oldsha"
  container=$(compose ps -q studio); [[ $container =~ ^[a-f0-9]{12,64}$ ]] || fail 'Exactly one existing running Kian Studio container required'
  [[ $(docker inspect --format '{{.Config.Image}}' "$container") == "$oldimage" ]] || fail 'Running image does not match installed state; investigate before updating'
  [[ $(docker inspect --format '{{.State.Running}}' "$container") == true ]] || fail 'Existing Studio must be running for verified backup'
  docker image inspect "$oldimage" >/dev/null || fail 'Prior image missing; preserve recovery option'
  gate
  docker build --label "org.opencontainers.image.revision=$sha" -t "$STUDIO_IMAGE" -f "$repo/studio/Dockerfile" "$repo"
  compose config --quiet
  docker run --rm --read-only --network none --cap-drop ALL --security-opt no-new-privileges --memory 128m --env-file "$envfile" -e STUDIO_RELEASE_SHA="$sha" "$STUDIO_IMAGE" node --input-type=module -e "import {configuration} from '/app/config.mjs'; configuration();"
  backup "$oldsha"
  # Backup has been verified; do not touch any other Compose project or Nginx/DNS.
  compose up -d --no-deps --no-build --pull never studio
  ready=0
  for i in $(seq 1 30); do if probe; then ready=1; break; fi; sleep 2; done
  [[ $ready == 1 ]] || fail "New runtime probe failed; prior image $oldimage and verified backup retained. Do not retry or restore automatically: review schema and recovery first."
  tmpstate=$(mktemp "$base/private/installed-sha.XXXXXX"); printf '%s\n' "$sha" > "$tmpstate"; mv -f "$tmpstate" "$state"
  printf 'STUDIO_UPDATE_LOOPBACK_READY; verify public HTTPS, article assets, OAuth and backup persistence separately.\n'
 ;;
 import)
  installed; need python3; need sha256sum
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  backup
  compose run --rm --no-deps --pull never -v "$repo:/legacy:ro" studio node /app/import-legacy.mjs /legacy
  compose exec -T studio node /app/blog-migration.mjs
  printf 'Private catalog and article drafts imported. Nothing automatically published.\n'
 ;;
 backup)
  installed; need python3; need sha256sum
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  backup
 ;;
 export)
  installed; id=${2:-}; [[ $id =~ ^[1-9][0-9]{0,11}$ ]] || fail 'Specify approved release ID'
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  stamp=$(date -u +%Y%m%dT%H%M%SZ)-$$
  path="/data/portfolio-$id-$stamp"; out="$base/private/bundles/$id-$stamp"
  compose exec -T studio node /app/portfolio-export.mjs "$id" "$path"
  install -d -m 700 "$out"
  docker cp "$(compose ps -q studio):$path/." "$out/"
  chmod -R go-rwx "$out"
  printf 'Private bundle: %s\n' "$out"
 ;;
 publisher-enable)
  [[ ${2:-} == --confirm-enable ]] || fail 'Explicit --confirm-enable required'
  installed; resources
  exec 9>"$base/private/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
  [[ -f $base/private/publisher-rehearsal.json && ! -L $base/private/publisher-rehearsal.json ]] || fail 'Complete publisher rehearsal first'
  [[ $(stat -c '%u:%a' "$base/private/publisher-rehearsal.json") == '0:600' ]] || fail 'Invalid rehearsal proof permissions'
  python3 - "$base/private/publisher-rehearsal.json" "$sha" <<'PY'
import datetime,json,re,sys
m=json.load(open(sys.argv[1]))
assert m["commit"]==sys.argv[2] and set(m["targets"])=={"en","fa","de"}
assert all(re.fullmatch(r"dpl_[A-Za-z0-9]+",t["candidate"]) for t in m["targets"].values())
stamp=datetime.datetime.fromisoformat(m["verified_at"].replace("Z","+00:00"))
assert datetime.timedelta(0)<=datetime.datetime.now(datetime.timezone.utc)-stamp<=datetime.timedelta(hours=24)
PY
  [[ -f $base/config/publication.env && ! -L $base/config/publication.env && $(stat -c '%u:%a' "$base/config/publication.env") == '0:600' ]] || fail 'Missing protected publisher config'
  for kind in service timer; do cmp -s "$repo/studio/deploy/kian-studio-publication.$kind.example" "/etc/systemd/system/kian-studio-publication.$kind" || fail 'Install exact reviewed publication units first'; done
  backup
  prior=$(mktemp "$base/config/studio.env.before-publisher.XXXXXX"); cp -p "$envfile" "$prior"
  next=$(mktemp "$base/config/studio.env.publisher.XXXXXX")
  awk '!/^[[:space:]]*STUDIO_PUBLICATION_ENABLED[[:space:]]*=/' "$envfile" > "$next"
  printf '\nSTUDIO_PUBLICATION_ENABLED=1\n' >> "$next"
  chmod 600 "$next"; mv -f "$next" "$envfile"
  ready=0
  if compose up -d --no-deps --force-recreate --no-build --pull never studio; then
   for i in $(seq 1 30); do if probe; then ready=1; break; fi; sleep 2; done
  fi
  if [[ $ready != 1 ]]; then
   cp -p "$prior" "$envfile"; compose up -d --no-deps --force-recreate --no-build --pull never studio || true
   fail 'Publisher activation failed; prior config restored, inspect runtime'
  fi
  if ! systemctl enable --now kian-studio-publication.timer; then
   systemctl disable --now kian-studio-publication.timer || true
   cp -p "$prior" "$envfile"; compose up -d --no-deps --force-recreate --no-build --pull never studio || true
   fail 'Timer activation failed; prior config restored'
  fi
  printf 'PUBLISHER ENABLED; owner must explicitly approve a publication.\n'
 ;;
 status)
  installed
  compose ps; probe
  container=$(compose ps -q studio); docker stats --no-stream "$container"
 ;;
 *) fail 'Use preflight | init-config | install --confirm-new-install | update --confirm-update | import | backup | export ID | publisher-enable --confirm-enable | status';;
esac
