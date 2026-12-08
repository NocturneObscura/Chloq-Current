#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo 'usage: bash build.sh SOURCE_CHECKOUT ENVIRONMENT_WORKDIR OUTDIR EXACT_REVISION' >&2; exit 2; }
recipe=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source_checkout=$(cd -- "$1" && pwd -P)
work=$(cd -- "$2" && pwd -P)
out="$3"
[[ "$out" == /* && ! -e "$out" && ! -L "$out" ]] || exit 2
revision="$4"
[[ "$revision" =~ ^[a-f0-9]{40}$ && "$(git -C "$source_checkout" rev-parse HEAD)" == "$revision" ]] || exit 2
cd -- "$work"
fetch() { [[ -f "$1" ]] || curl --proto '=https' --tlsv1.2 --fail --silent --show-error --retry 2 --max-time 120 "$2" -o "$1"; }
hash() { printf '%s  %s\n' "$1" "$2" | sha256sum -c -; }
ver=24.22.3
lin="node-v$ver-linux-x64.tar.xz"
win="node-v$ver-win-x64.zip"
fetch "$lin" "https://nodejs.org/dist/v$ver/$lin"
fetch "$win" "https://nodejs.org/dist/v$ver/$win"
fetch postject.tgz https://registry.npmjs.org/postject/-/postject-1.0.0-alpha.6.tgz
hash 4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb "$lin"
hash e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f "$win"
[[ "$(openssl dgst -sha512 -binary postject.tgz | openssl base64 -A)" == b9Eb8h2eVqNE8edvKdwqkrY6O7kAwmI8kcnBv1NScolYJbo59XUF0noFq+lxbC1yN20bmC0WBEbDC5H/7ASb0A== ]] || exit 3
set -o noclobber
tar -xOf "$lin" "node-v$ver-linux-x64/bin/node" > node-linux
chmod u+x node-linux
[[ "$(./node-linux -v)" == "v$ver" ]] || exit 3
unzip -p "$win" "node-v$ver-win-x64/node.exe" > verified-node.exe
unzip -p "$win" "node-v$ver-win-x64/LICENSE" > node-license.txt
hash 86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6 verified-node.exe
hash ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9 node-license.txt
tar -xzOf postject.tgz package/dist/api.js > postject-api.cjs
./node-linux "$source_checkout/scripts/build_local_release.mjs" --out "$work/payload-build"
payload="$work/payload-build/payload"
read -r manifest_sha _ < <(sha256sum "$payload/release-manifest.json")
./node-linux "$source_checkout/scripts/verify_local_release.mjs" --directory "$payload" --expected-manifest-sha256 "$manifest_sha"
cp -- "$recipe/windows-app-readiness.js" "$recipe/smoke.mjs" "$work/"
read -r server_sha _ < <(sha256sum "$payload/backend/server.js")
./node-linux "$recipe/transform-shutdown.cjs" "$payload/backend/server.js" instrumented-server.js "$server_sha"
./node-linux "$recipe/prepare.mjs" "$recipe/bootstrap.template.cjs" "$payload" "$revision"
CHLOQ_PINNED_SERVER="$payload/backend/server.js" ./node-linux --test "$recipe/test-active-metrics.cjs"
./node-linux --check instrumented-server.js
./node-linux --check hardwareVector.software.js
./node-linux smoke.mjs "$payload"
cp -a "$payload" mutant
printf '\n// test-only tampered UI\n' >> mutant/frontend/app.js
if HOME="$work/home" ./node-linux bootstrap.cjs --linux-build-control "$work/mutant" "$work/windows-app-readiness.js" "$work/node-license.txt" > mutant.out 2>mutant.err; then
  echo 'Corrupted payload unexpectedly accepted' >&2; exit 4
fi
grep -Fx SHELL_PAYLOAD_MISMATCH mutant.err
[[ ! -s mutant.out && -z "$(find "$work/home/stage-parent" -mindepth 1 -print -quit)" ]]
./node-linux --experimental-sea-config one.json
./node-linux --experimental-sea-config two.json
cmp one.blob two.blob
sha256sum one.blob
mkdir -- "$out"
exe="$out/chloq-private-shell-win-x64-unsigned.exe"
python3 -I "$recipe/inspect-pe.py" unsigned-copy verified-node.exe "$exe"
./node-linux - "$exe" <<'JS'
const {inject}=require('./postject-api.cjs'),{readFileSync}=require('node:fs');
inject(process.argv[2],'NODE_SEA_BLOB',readFileSync('one.blob'),{
 sentinelFuse:'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',overwrite:false,
}).catch(e=>{console.error(e);process.exitCode=1});
JS
python3 -I "$recipe/inspect-pe.py" verify-injected "$exe" one.blob
sha256sum "$exe"
