#!/usr/bin/env bash
set -euo pipefail
umask 077
# Session-only, dedicated new file. Never formats a partition or edits boot config.
if [[ "${1:-}" == --check ]]; then
  findmnt -no SOURCE,FSTYPE,OPTIONS -T /var/lib
  df -B1 --output=avail /var/lib
  swapon --show --bytes
  exit 0
fi
[[ "${1:-}" == --start ]] || { echo 'Usage: encrypted_ssd_swap.sh --check|--start' >&2; exit 2; }
[[ "$EUID" == 0 ]] || { echo 'Administrator authentication must occur locally with sudo.' >&2; exit 1; }
for command in findmnt df fallocate losetup cryptsetup mkswap swapon flock; do command -v "$command" >/dev/null; done
exec 9>/run/chloq-encrypted-swap.lock
flock -n 9 || { echo 'Another setup is running' >&2; exit 1; }
[[ ! -e /dev/mapper/chloq-session-swap ]] || { echo 'Mapping already exists; refusing duplicate setup' >&2; exit 1; }
filesystem="$(findmnt -no FSTYPE -T /var/lib)"
[[ "$filesystem" == ext4 ]] || { echo 'This tested filesystem path requires ext4' >&2; exit 1; }
available="$(df -B1 --output=avail /var/lib | tail -1 | tr -d ' ')"
[[ "$available" =~ ^[0-9]+$ && "$available" -ge 12884901888 ]] || { echo 'Need 12 GiB free to retain at least 8 GiB after allocation' >&2; exit 1; }
directory="$(mktemp -d /var/lib/chloq-session-swap.XXXXXXXX)"
file="$directory/backing.bin"
loop=''; mapped=0; active=0
cleanup() {
  if [[ "$active" == 0 ]]; then
    if [[ "$mapped" == 1 ]]; then cryptsetup close chloq-session-swap || return; fi
    if [[ -n "$loop" ]]; then losetup --detach "$loop" || true; fi
  fi
  echo "Dedicated backing file retained at $file; no unrelated files removed." >&2
}
trap cleanup EXIT
fallocate -l 4G "$file"
chmod 600 "$file"
loop="$(losetup --find --show "$file")"
cryptsetup open --type plain --cipher aes-xts-plain64 --key-size 256 --key-file /dev/urandom "$loop" chloq-session-swap
mapped=1
mkswap /dev/mapper/chloq-session-swap
swapon --priority 10 /dev/mapper/chloq-session-swap
active=1
swapon --show --bytes
echo "Session swap active; existing zram unchanged. Backing file: $file"
echo 'No boot persistence or hibernation support. Do not swapoff under memory pressure.'
