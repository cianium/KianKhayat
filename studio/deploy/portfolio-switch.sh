#!/usr/bin/env bash
# Static release staging and atomic pointer switching. No automatic Nginx edits.
set -Eeuo pipefail
umask 022
base=/srv/kian-studio/www
fail(){ echo "NO-GO: $*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail 'Run as root after reviewing'
for c in python3 flock realpath curl nginx; do command -v "$c" >/dev/null || fail "Missing $c"; done
install -d -m 755 "$base" "$base/releases"
exec 9>"$base/.switch.lock"; flock -n 9 || fail 'Another release switch is running'
validate(){
 python3 - "$1" <<'PY'
import os,json,re,sys,pathlib
p=pathlib.Path(sys.argv[1])
m=json.loads((p/'release.json').read_text())
assert m['status']=='built-not-deployed' and type(m['id']) is int and m['id']>0
assert re.fullmatch('[a-f0-9]{64}',m['digest']) and re.fullmatch('[a-f0-9]{40}',m['commit'])
assert not p.is_symlink()
for f in p.rglob('*'):
 assert not f.is_symlink() and (f.is_file() or f.is_dir()), 'Unsafe file '+str(f)
for lang in ('en','de','fa'):
 root=p/'sites'/lang
 for file in ('index.html','work/index.html','articles/index.html','admin/index.html','404.html','robots.txt','sitemap.xml','rss.xml'):
  assert (root/file).is_file(), 'Missing '+lang+'/'+file
 for f in root.rglob('*'):
  assert not any(part.startswith('.') for part in f.relative_to(root).parts)
  assert f.suffix.lower() not in ('.sqlite','.db','.pem','.key','.map','.env','.wal','.shm')
print(str(m['id'])+'-'+m['digest'][:12]+'-'+m['commit'][:12])
PY
}
point(){
 local id=$1 tmp="$base/.current.$$"
 ln -s "$base/releases/$id" "$tmp"
 mv -Tf "$tmp" "$base/current"
}
check_live(){
 local expected=$1
 # TLS verification against the local Nginx; no insecure curl or DNS override globally.
 for host in kiankhayat.me de.kiankhayat.me fa.kiankhayat.me; do
  [[ $(curl -fsS --max-time 10 --resolve "$host:443:127.0.0.1" "https://$host/__kian_release.txt") == "$expected" ]] || return 1
  for path in / /work/ /articles/ /sitemap.xml; do
   [[ $(curl -sS --max-time 10 --resolve "$host:443:127.0.0.1" -o /dev/null -w '%{http_code}' "https://$host$path") == 200 ]] || return 1
  done
 done
}
case "${1:-}" in
 stage)
  [[ -n ${2:-} ]] || fail 'Specify trusted built release directory'
  source=$(realpath -e -- "$2")
  id=$(validate "$source") || fail 'Invalid release'
  [[ ! -e $base/releases/$id ]] || fail 'Release already exists'
  staging=$(mktemp -d "$base/releases/.stage.XXXXXX")
  trap 'rm -rf -- "$staging"' EXIT
  cp -a -- "$source/." "$staging/"
  [[ $(validate "$staging") == "$id" ]] || fail 'Staged copy invalid'
  for lang in en de fa; do printf '%s\n' "$id" > "$staging/sites/$lang/__kian_release.txt"; done
  chown -R root:root "$staging"; find "$staging" -type d -exec chmod 755 {} +; find "$staging" -type f -exec chmod 644 {} +
  mv -T -- "$staging" "$base/releases/$id"
  trap - EXIT
  echo "STAGED $id; no live changes"
 ;;
 initialize)
  id=${2:-}; [[ $id =~ ^[0-9]+-[a-f0-9]{12}-[a-f0-9]{12}$ && -d $base/releases/$id ]] || fail 'Invalid staged release'
  [[ ${3:-} == --confirm-before-nginx && ! -e $base/current && ! -L $base/current ]] || fail 'Initialize only before configuring new Nginx roots'
  point "$id"
  echo 'Initialized pointer only; configure and test Nginx manually.'
 ;;
 activate|rollback)
  id=${2:-}; [[ $id =~ ^[0-9]+-[a-f0-9]{12}-[a-f0-9]{12}$ && -d $base/releases/$id ]] || fail 'Invalid staged release'
  [[ ${3:-} == --confirm-switch ]] || fail 'Explicit --confirm-switch required'
  [[ -L $base/current ]] || fail 'No current release; initialize before configuring Nginx'
  old=$(basename -- "$(realpath -e "$base/current")")
  [[ $old =~ ^[0-9]+-[a-f0-9]{12}-[a-f0-9]{12}$ && $(realpath -e "$base/current") == "$base/releases/$old" ]] || fail 'Current pointer not managed by this script'
  nginx -t
  check_live "$old" || fail 'Current Nginx roots/TLS do not match the managed release'
  # This command does not change legacy redirects. Operator must reconcile
  # active redirect include with the target release before switching.
  point "$id"
  if ! check_live "$id"; then point "$old"; check_live "$old" || fail 'Pointer restored but previous health check failed; operator intervention required'; fail "Health failed; restored previous pointer $old"; fi
  printf 'SWITCHED %s; previous %s\n' "$id" "$old"
 ;;
 *) fail 'Use stage DIR | initialize ID --confirm-before-nginx | activate/rollback ID --confirm-switch';;
esac
