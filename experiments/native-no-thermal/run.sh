#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 3 || ! "${1}" = /* || ! "${2}" = /* || ! "${3}" =~ ^(A|B|smoke)$ ]]; then
  echo 'Usage: bash run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf A|B|smoke' >&2; exit 2
fi
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
node=$(command -v node)
printf '%s  %s\n' 'd6fbb47c57ce3495ca246b21010e1c46223f3f501b8465cd0b47139888b9f1fe' "$1" | sha256sum -c -
printf '%s  %s\n' '8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e' "$2" | sha256sum -c -
tar -xzf "$1" -C "$work"
env -i PATH=/usr/bin:/bin HOME="$work" DIAG_CASES="$3" \
  /usr/bin/timeout --kill-after=10s 210s /usr/bin/unshare -U -r -n \
  /usr/bin/python3 "$here/isolate.py" "$(readlink /proc/self/ns/net)" "$node" \
  "$work/llama-b11200/llama-server" "$2"
