#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 3 ]] || { echo 'usage: bash build.sh SOURCE_CHECKOUT ENVIRONMENT_WORKDIR OUTDIR' >&2; exit 2; }
recipe=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source_checkout=$(cd -- "$1" && pwd -P)
work=$(cd -- "$2" && pwd -P)
out="$3"
[[ "$out" == /* && ! -e "$out" && ! -L "$out" ]] || exit 2
[[ "$(git -C "$source_checkout" rev-parse HEAD)" == 15a541fef11bd52953f9a10e61a21910b41b2db6 ]] || exit 2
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
./node-linux "$source_checkout/scripts/verify_local_release.mjs" --directory "$payload" --expected-manifest-sha256 8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5
./node-linux "$recipe/bootstrap.cjs" --linux-build-control "$payload" "$work/node-license.txt"
cp --no-clobber "$recipe/bootstrap.cjs" ./bootstrap.cjs
./node-linux - "$payload" <<'JS'
const fs=require('node:fs'), p=require('node:path');
const [, , d]=process.argv;
const mf=JSON.parse(fs.readFileSync(p.join(d,'release-manifest.json')));
const assets={'node-notices':'node-license.txt'};
for(const f of ['release-manifest.json',...mf.files.map(x=>x.path)])assets['payload/'+f]=p.join(d,f);
for(const name of ['first','second'])fs.writeFileSync(name+'.json',JSON.stringify({
 main:'bootstrap.cjs',output:name+'.blob',disableExperimentalSEAWarning:true,useCodeCache:false,useSnapshot:false,execArgvExtension:'none',assets}),{flag:'wx'});
JS
./node-linux --experimental-sea-config first.json
./node-linux --experimental-sea-config second.json
cmp first.blob second.blob
hash 2fafa9f463a416beb389380691dd03a26b00107065bf7c9d7b4a50b79024de7c first.blob
mkdir -- "$out"
exe="$out/chloq-packaging-preflight-unsigned-win-x64.exe"
python3 -I "$recipe/inspect-pe.py" unsigned-copy verified-node.exe "$exe"
./node-linux - "$exe" <<'JS'
const {inject}=require('./postject-api.cjs'),{readFileSync}=require('node:fs');
inject(process.argv[2],'NODE_SEA_BLOB',readFileSync('first.blob'),{
 sentinelFuse:'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',overwrite:false,
}).catch(e=>{console.error(e);process.exitCode=1});
JS
python3 -I "$recipe/inspect-pe.py" verify-injected "$exe" first.blob
sha256sum "$exe"
