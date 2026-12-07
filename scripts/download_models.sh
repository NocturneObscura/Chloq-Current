#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${1:-base}"
case "$PROFILE" in micro|base|middle|all) ;; *) echo "Usage: $0 {micro|base|middle|all}" >&2; exit 2 ;; esac
if ! ASSET_ROWS="$(node "$ROOT/scripts/resolve_assets.mjs" --shell)"; then exit 2; fi
declare -A MODEL_PATHS MODEL_HASHES MODEL_COUNTS
MODEL_DIR=""
while IFS=$'\t' read -r kind tier role asset digest; do
  case "$kind" in
    runtime) ;;
    models) MODEL_DIR="$asset" ;;
    file)
      index="${MODEL_COUNTS[$tier]:-0}"
      MODEL_PATHS["$tier:$index"]="$asset"; MODEL_HASHES["$tier:$index"]="$digest"
      MODEL_COUNTS["$tier"]=$((index+1)) ;;
    *) echo "ASSET_CONFIGURATION_INVALID" >&2; exit 2 ;;
  esac
done <<< "$ASSET_ROWS"
[[ -n "$MODEL_DIR" ]] || { echo "ASSET_CONFIGURATION_INVALID" >&2; exit 2; }
verify_asset() {
  local actual
  actual="$(sha256sum < "$1")"
  [[ "${actual%% *}" == "$2" ]]
}

download() {
  local url="$1"
  local output="$2"
  local expected="$3"
  mkdir -p -- "$(dirname -- "$output")"
  if [[ -s "$output" ]]; then
    verify_asset "$output" "$expected"
    echo "[$(date -Is)] Already present: $(basename "$output")"
    return
  fi
  echo "[$(date -Is)] Downloading $(basename "$output")"
  curl --fail --location --retry 8 --retry-all-errors --continue-at - \
    --output "$output.part" "$url"
  verify_asset "$output.part" "$expected"
  mv "$output.part" "$output"
  echo "[$(date -Is)] Completed $(basename "$output")"
}

if [[ "$PROFILE" == "micro" || "$PROFILE" == "all" ]]; then
  download \
    "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/067b946cf014b7c697f3654f621d577a3e3afd1c/Llama-3.2-1B-Instruct-Q4_K_M.gguf" \
    "${MODEL_PATHS[1B:0]}" "${MODEL_HASHES[1B:0]}"
fi

if [[ "$PROFILE" == "base" || "$PROFILE" == "all" ]]; then
# 3B everyday/reasoning tier: Apache-2.0, official ggml-org quantization.
download \
  "https://huggingface.co/ggml-org/SmolLM3-3B-GGUF/resolve/main/SmolLM3-Q4_K_M.gguf?download=true" \
  "${MODEL_PATHS[3B:0]}" "${MODEL_HASHES[3B:0]}"

# 7B coding/midweight tier: Apache-2.0 official Qwen quantization (two shards).
download \
  "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/resolve/main/qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf?download=true" \
  "${MODEL_PATHS[7B:0]}" "${MODEL_HASHES[7B:0]}"
download \
  "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/resolve/main/qwen2.5-7b-instruct-q4_k_m-00002-of-00002.gguf?download=true" \
  "${MODEL_PATHS[7B:1]}" "${MODEL_HASHES[7B:1]}"

# 9B escalation tier: Gemma 2 9B IT at IQ3_M to fit a 7 GiB shared-memory laptop.
# It is intentionally not kept resident beside the other tiers.
download \
  "https://huggingface.co/bartowski/gemma-2-9b-it-GGUF/resolve/main/gemma-2-9b-it-IQ3_M.gguf?download=true" \
  "${MODEL_PATHS[9B:0]}" "${MODEL_HASHES[9B:0]}"
fi

if [[ "$PROFILE" == "middle" || "$PROFILE" == "all" ]]; then
  # Practical ~5B class: current strong small models cluster at 4B.
  download \
    "https://huggingface.co/ggml-org/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf?download=true" \
    "${MODEL_PATHS[4B:0]}" "${MODEL_HASHES[4B:0]}"

  # Upper-middle challenger. Admission may reject it under live RAM pressure.
  download \
    "https://huggingface.co/bartowski/mistralai_Ministral-3-8B-Reasoning-2512-GGUF/resolve/main/mistralai_Ministral-3-8B-Reasoning-2512-Q4_K_M.gguf?download=true" \
    "${MODEL_PATHS[8B:0]}" "${MODEL_HASHES[8B:0]}"
fi

echo "[$(date -Is)] CHLOQ $PROFILE model downloads complete."
find "$MODEL_DIR" -type f -name '*.gguf' -exec du -h {} +
