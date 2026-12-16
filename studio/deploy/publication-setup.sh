#!/usr/bin/env bash
# One-time provisioning and rehearsal for Kian Studio only. No DNS or Vercel settings edits.
set -Eeuo pipefail
umask 077
BASE=/srv/kian-studio
PRIVATE="$BASE/private"
PUBLISHER="$BASE/publisher"
SOURCE="$PUBLISHER/source"
CONFIG="$BASE/config/publication.env"
STATE="$PRIVATE/installed-sha"
REPO=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
fail(){ printf 'NO-GO: %s\n' "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail 'Run as root after reviewing the script'
[[ -f $STATE && ! -L $STATE ]] || fail 'Existing Studio installation required'
sha=$(cat "$STATE")
[[ $sha =~ ^[a-f0-9]{40}$ ]] || fail 'Invalid installed SHA'
need(){ command -v "$1" >/dev/null || fail "Missing $1"; }
for cmd in git docker python3 flock systemctl systemd-run install stat awk df; do need "$cmd"; done
[[ $(git -c safe.directory="$REPO" -C "$REPO" rev-parse HEAD) == "$sha" ]] || fail 'Use the exact installed checkout'
[[ -z $(git -c safe.directory="$REPO" -C "$REPO" status --porcelain --untracked-files=no) ]] || fail 'Tracked checkout modified'
[[ $(docker inspect --format '{{.Config.Image}}' kian-studio-studio-1) == "kian-studio:$sha" ]] || fail 'Running Studio does not match installed revision'
[[ $(docker inspect --format '{{.State.Health.Status}}' kian-studio-studio-1) == healthy ]] || fail 'Studio not healthy'
check_config(){
 [[ -f $CONFIG && ! -L $CONFIG && $(stat -c '%u:%a' "$CONFIG") == '0:600' ]] || fail 'Create root-owned mode-600 publication.env using prepare and sudoedit'
 # Do not source the file as a shell script. systemd parses the EnvironmentFile.
}
check_host(){
 [[ -x /usr/bin/node ]] || fail 'Node 24 executable required at /usr/bin/node'
 [[ $(/usr/bin/node -p 'process.versions.node.split(".")[0]') == 24 ]] || fail 'Host Node 24 required'
 [[ -x /usr/local/bin/vercel ]] || fail 'Install reviewed Vercel CLI 69.2.0 separately'
 [[ $(/usr/local/bin/vercel --version 2>&1) =~ 69\.2\.0 ]] || fail 'Expected Vercel CLI 69.2.0'
 local mem disk
 mem=$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)
 disk=$(df -Pk "$PRIVATE" | awk 'END{print $4}')
 printf 'MemAvailable KiB: %s; available disk KiB: %s\n' "$mem" "$disk"
 [[ $mem -ge 2097152 && $disk -ge 8388608 ]] || fail 'Need 2 GiB available memory and 8 GiB free disk after provisioning'
}
check_source(){
 [[ -d $SOURCE && ! -L $SOURCE && $(stat -c '%u' "$SOURCE") == 0 ]] || fail 'Run prepare first'
 [[ $(git -C "$SOURCE" rev-parse HEAD) == "$sha" && -z $(git -C "$SOURCE" status --porcelain --untracked-files=no) ]] || fail 'Trusted publisher checkout mismatch'
}
prepare(){
 exec 9>"$PRIVATE/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
 install -d -m 700 "$PUBLISHER" "$PUBLISHER/home" "$PUBLISHER/clamav"
 if [[ ! -e $SOURCE ]]; then
  temp=$(mktemp -d "$PUBLISHER/source.XXXXXX")
  git clone --no-tags --single-branch --branch main https://github.com/cianium/KianKhayat.git "$temp"
  [[ $(git -C "$temp" rev-parse HEAD) == "$sha" ]] || fail 'Installed revision must equal current reviewed main'
  git -C "$temp" checkout --detach "$sha"
  chmod -R go-w "$temp"
  mv -T "$temp" "$SOURCE"
 fi
 check_source
 if [[ ! -e $CONFIG ]]; then install -m 600 "$SOURCE/studio/deploy/publication.env.example" "$CONFIG"; fi
 check_config
 printf 'Publisher source prepared. Configure Node 24, Vercel CLI, pinned builder, current ClamAV database and %s securely.\n' "$CONFIG"
}
run_check(){
 check_config;check_source;check_host
 systemd-run --wait --collect --pipe --quiet \
  --property=Type=oneshot --property=User=root --property=Group=root --property=UMask=0077 \
  --property="EnvironmentFile=$CONFIG" --property="Environment=KIAN_WORKER_LOCKED=1" \
  --property="WorkingDirectory=$SOURCE" --property=NoNewPrivileges=true \
  --property=PrivateTmp=true --property=ProtectHome=true --property=ProtectSystem=strict \
  --property="ReadWritePaths=$PRIVATE $PUBLISHER/home /run/docker.sock" \
  --property=TimeoutStartSec=90min \
  /usr/bin/flock -n "$PRIVATE/operation.lock" /usr/bin/node "$SOURCE/studio/deploy/publication-host.mjs" "$@"
}
install_units(){
 check_config;check_source;check_host
 exec 9>"$PRIVATE/operation.lock"; flock -n 9 || fail 'Another Kian operation is running'
 for kind in service timer; do
  target="/etc/systemd/system/kian-studio-publication.$kind"
  src="$SOURCE/studio/deploy/kian-studio-publication.$kind.example"
  if [[ -e $target ]]; then cmp -s "$src" "$target" || fail "Existing $target differs; review replacement separately"
  else install -m 644 "$src" "$target"; fi
 done
 systemctl daemon-reload
 printf 'Units installed, not enabled. Complete rehearsal before enabling the Studio flag and timer.\n'
}
case "${1:-preflight}" in
 prepare) [[ ${2:-} == --confirm ]] || fail 'Explicit --confirm required'; prepare;;
 preflight) run_check --check;;
 rehearse) [[ ${2:-} =~ ^[1-9][0-9]{0,11}$ && ${3:-} == --confirm-stage ]] || fail 'Specify release ID and --confirm-stage (no promotion)';run_check --rehearse "$2";;
 install-units) [[ ${2:-} == --confirm ]] || fail 'Explicit --confirm required';install_units;;
 *) fail 'Use prepare --confirm | preflight | rehearse ID --confirm-stage | install-units --confirm';;
esac
