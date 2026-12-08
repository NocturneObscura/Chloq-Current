#!/usr/bin/env bash
set -euo pipefail
umask 077
ulimit -c 0
# Explicit flags override inherited logger settings; never write model prompts.
unset LLAMA_ARG_LOG_FILE LLAMA_API_KEY LLAMA_ARG_API_KEY LLAMA_ARG_API_KEY_FILE
unset LLAMA_ARG_CORS_ORIGINS LLAMA_ARG_WEBUI LLAMA_ARG_LOG_PROMPTS_DIR LLAMA_ARG_SLOT_SAVE_PATH

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TIER="${1:-3B}"
NODE_BIN=node
if [[ "${CHLOQ_MANAGED_LAUNCH:-0}" == 1 ]]; then
  NODE_BIN="${CHLOQ_MANAGED_NODE:-}"
  [[ "$NODE_BIN" == /* && -f "$NODE_BIN" && -x "$NODE_BIN" ]] || { echo "MANAGED_NODE_UNAVAILABLE" >&2; exit 2; }
fi
CONTEXT_SIZE=4096
BATCH_SIZE=2048
UBATCH_SIZE=512
case "${CHLOQ_LOW_MEMORY_PROFILE:-0}" in
  0) ;;
  1)
    [[ "$TIER" == 1B ]] || { echo "Low-memory profile is restricted to experimental 1B" >&2; exit 2; }
    CONTEXT_SIZE=1024
    BATCH_SIZE=128
    UBATCH_SIZE=64
    ;;
  *) echo "Invalid low-memory profile" >&2; exit 2 ;;
esac
case "${CHLOQ_REASONING_STUDY:-0}" in
  0) ;;
  1)
    [[ "$TIER" == 3B || "$TIER" == 4B ]] || { echo "Reasoning study requires 3B or 4B" >&2; exit 2; }
    [[ "${CHLOQ_LOW_MEMORY_PROFILE:-0}" == 0 && "${CHLOQ_EXPERIMENTAL_LOW_CPU:-0}" == 0 && "${CHLOQ_EXPERIMENTAL_K_CACHE:-f16}" == f16 ]] || { echo "Conflicting reasoning study profiles" >&2; exit 2; }
    case "${CHLOQ_STUDY_CONTEXT:-1024}" in
      1024|2048) CONTEXT_SIZE="${CHLOQ_STUDY_CONTEXT:-1024}" ;;
      *) echo "Invalid reasoning study context" >&2; exit 2 ;;
    esac
    BATCH_SIZE=128; UBATCH_SIZE=64 ;;
  *) echo "Invalid reasoning study flag" >&2; exit 2 ;;
esac
CPU_ARGS=(--threads 6)
case "${CHLOQ_EXPERIMENTAL_LOW_CPU:-0}" in
  0) ;;
  1)
    [[ "$TIER" == 1B && "${CHLOQ_LOW_MEMORY_PROFILE:-0}" == 1 ]] || { echo "Low-CPU profile requires experimental 1B low-memory profile" >&2; exit 2; }
    CPU_ARGS=(--threads 2 --threads-batch 2 --poll 0 --poll-batch 0) ;;
  *) echo "Invalid experimental low-CPU profile" >&2; exit 2 ;;
esac
if [[ "${CHLOQ_REASONING_STUDY:-0}" == 1 ]]; then
  CPU_ARGS=(--threads 2 --threads-batch 2 --poll 0 --poll-batch 0)
fi
CACHE_K=f16
case "${CHLOQ_EXPERIMENTAL_K_CACHE:-f16}" in
  f16) ;;
  q8_0)
    [[ "$TIER" == 1B && "${CHLOQ_LOW_MEMORY_PROFILE:-0}" == 1 ]] || { echo "Quantized K cache requires experimental 1B low-memory profile" >&2; exit 2; }
    CACHE_K=q8_0 ;;
  *) echo "Invalid experimental K cache" >&2; exit 2 ;;
esac
PID_FILE="$ROOT/logs/llama-server.pid"
LOG_FILE="$ROOT/logs/llama-server.log"

# Native options are supplied explicitly. Inherited LLAMA_* settings can append
# extra keys or enable auxiliary services despite the visible argv.
for inherited_llama_name in "${!LLAMA_@}"; do unset "$inherited_llama_name"; done

# Resolve one complete immutable configuration tuple before any launch/log write.
if ! ASSET_ROWS="$("$NODE_BIN" "$ROOT/scripts/resolve_assets.mjs" --shell)"; then exit 2; fi
RUNTIME=""; MODEL=""; COMPANIONS=(); ALLOWED_MODELS=()
while IFS=$'\t' read -r kind tier role asset digest; do
  case "$kind" in
    runtime) RUNTIME="$asset" ;;
    models) ;;
    file)
      if [[ "$role" == primary ]]; then
        ALLOWED_MODELS+=("$asset")
        if [[ "$tier" == "$TIER" ]]; then MODEL="$asset"; fi
      elif [[ "$tier" == "$TIER" ]]; then COMPANIONS+=("$asset"); fi ;;
    *) echo "ASSET_CONFIGURATION_INVALID" >&2; exit 2 ;;
  esac
done <<< "$ASSET_ROWS"
[[ -n "$RUNTIME" && -n "$MODEL" ]] || { echo "ASSET_CONFIGURATION_INVALID" >&2; exit 2; }

if [[ ! -x "$RUNTIME" ]]; then
  echo "llama.cpp runtime not found at $RUNTIME" >&2
  exit 1
fi
# Never restart the known crashed identity or promote the diagnostic replacement
# via this production launcher. This negative hold is not a generic safety proof.
"$NODE_BIN" --input-type=module - "$ROOT" "$RUNTIME" <<'NODE'
const [root,runtime]=process.argv.slice(2);
const {boundedRuntimeIdentity,runtimeLaunchHold}=await import(`${root}/scripts/lib/trial_runtime_gate.mjs`);
const hold=runtimeLaunchHold(boundedRuntimeIdentity(runtime));
if(hold){console.error(`[CHLOQ] ${hold}`);process.exit(1);}
NODE
"$NODE_BIN" --input-type=module - "$ROOT" <<'NODE'
const [root]=process.argv.slice(2);
const {runtimeTerminationSupport}=await import(`${root}/backend/runtimeTermination.js`);
if(!runtimeTerminationSupport().supported){console.error('NATIVE_PROCESS_CONTROL_UNAVAILABLE');process.exit(1);}
NODE
for asset in "$MODEL" "${COMPANIONS[@]}"; do
  if [[ ! -f "$asset" ]]; then
    echo "Configured model or companion is not ready" >&2; exit 1
  fi
done

# Verify only the selected model and its companions before touching an existing runtime.
[[ -x /usr/bin/setpriv ]] || { echo "MODEL_VERIFY_GUARD_UNAVAILABLE" >&2; exit 1; }
CHLOQ_VERIFY_PARENT_PID="$$" /usr/bin/setpriv --pdeathsig KILL -- "$NODE_BIN" "$ROOT/scripts/verify_models.mjs" --tier "$TIER" --expected-assets "$ASSET_ROWS" || { echo "MODEL_INTEGRITY_FAILED" >&2; exit 1; }

mkdir -p "$ROOT/logs"
exec 9>"$ROOT/logs/llama-server.lock"
flock -w 25 9 || { echo "Another model launch is in progress" >&2; exit 1; }
if [[ -f "$PID_FILE" ]]; then
  old_pid="$(<"$PID_FILE")"
  if [[ "$old_pid" =~ ^[0-9]+$ ]] && kill -0 "$old_pid" 2>/dev/null; then
    [[ -r "$PID_FILE.identity" ]] || { echo "Saved PID does not belong to a verified runtime identity" >&2; exit 1; }
    "$NODE_BIN" --input-type=module - "$ROOT" "$old_pid" <<'NODE'
import fs from 'node:fs';
const [root, pid] = process.argv.slice(2);
const { processIdentity, sameProcess } = await import(`${root}/backend/processIdentity.js`);
const saved = JSON.parse(fs.readFileSync(`${root}/logs/llama-server.pid.identity`, 'utf8'));
if (!sameProcess(saved, processIdentity(Number(pid)))) throw new Error('Runtime identity mismatch; refusing termination');
NODE
    if [[ ! -r "/proc/$old_pid/cmdline" ]] || [[ "$(readlink -f "/proc/$old_pid/exe")" != "$(readlink -f "$RUNTIME")" ]]; then
      echo "Saved PID does not belong to the configured runtime; refusing to terminate it" >&2
      exit 1
    fi
    mapfile -d '' -t old_args < "/proc/$old_pid/cmdline"
    # Same exact argv matcher as discovery/native cleanup. Neither a directory
    # prefix nor a companion path authorizes termination of a saved PID.
    if ! "$NODE_BIN" --input-type=module - "$ROOT" "$old_pid" "${ALLOWED_MODELS[@]}" <<'NODE'
import fs from 'node:fs';
const [root,pid,...allowed]=process.argv.slice(2);
const {modelTierFromCommand}=await import(`${root}/backend/modelAssets.js`);
const assets={tiers:Object.fromEntries(allowed.map((file,index)=>[String(index),{path:file}]))};
process.exit(modelTierFromCommand(fs.readFileSync(`/proc/${pid}/cmdline`,'utf8').split('\0'),assets)===null?1:0);
NODE
    then echo "Saved PID is not a CHLOQ-owned model" >&2; exit 1; fi
    "$NODE_BIN" --input-type=module - "$ROOT" <<'NODE'
import fs from 'node:fs';
const [root]=process.argv.slice(2);
const {terminateOwnedRuntime}=await import(`${root}/backend/runtimeTermination.js`);
const original=JSON.parse(fs.readFileSync(`${root}/logs/llama-server.pid.identity`,'utf8'));
if(!await terminateOwnedRuntime(original)){
  console.error('LOCAL_RUNTIME_CLEANUP_UNCONFIRMED');process.exit(1);
}
NODE
  fi
fi

# The file path is not a credential. Never put the bearer value in argv/env/logs.
AUTH_FILE="$("$NODE_BIN" --input-type=module - "$ROOT" <<'NODE'
const [root]=process.argv.slice(2);
const {createRuntimeAuthorization}=await import(`${root}/backend/runtimeAccess.js`);
console.log(createRuntimeAuthorization());
NODE
)"
LAUNCH_COMMAND=("$RUNTIME")
if [[ -n "${CHLOQ_RUNTIME_OWNER_PID:-}" ]]; then
  [[ "$CHLOQ_RUNTIME_OWNER_PID" =~ ^[0-9]+$ && -x /usr/bin/setpriv ]] || { echo "Owner guard unavailable" >&2; exit 1; }
  LAUNCH_COMMAND=("$NODE_BIN" "$ROOT/scripts/runtime_owner_guard.mjs" "$CHLOQ_RUNTIME_OWNER_PID" "$RUNTIME")
fi
RUNTIME_ARGS=(serve \
  --model "$MODEL" \
  --host 127.0.0.1 \
  --port 8080 \
  --api-key-file "$AUTH_FILE" \
  --cors-origins localhost \
  --no-webui \
  "${CPU_ARGS[@]}" \
  --ctx-size "$CONTEXT_SIZE" \
  --batch-size "$BATCH_SIZE" \
  --ubatch-size "$UBATCH_SIZE" \
  --parallel 1 \
  --cache-type-k "$CACHE_K" \
  --cache-type-v f16 \
  --no-slots \
  --log-disable \
  --n-gpu-layers 0)
if [[ "${CHLOQ_MANAGED_LAUNCH:-0}" == 1 ]]; then
  [[ -n "${CHLOQ_RUNTIME_OWNER_PID:-}" && -n "${CHLOQ_RUNTIME_LAUNCH_RECORD:-}" ]] || { echo "Managed ownership required" >&2;exit 1; }
  flock -u 9;exec 9>&-
  exec "${LAUNCH_COMMAND[@]}" "${RUNTIME_ARGS[@]}" >"$LOG_FILE" 2>&1
fi
nohup "${LAUNCH_COMMAND[@]}" "${RUNTIME_ARGS[@]}" >"$LOG_FILE" 2>&1 9>&- &
launch_pid=$!
if [[ -n "${CHLOQ_RUNTIME_OWNER_PID:-}" ]]; then
  # The guard writes the actual runtime PID/identity, not its own PID. Wait for
  # registration inside the existing bounded launcher before caller cancellation.
  registered=false
  for _ in {1..100}; do
    if CHLOQ_REGISTER_AUTH_FILE="$AUTH_FILE" "$NODE_BIN" --input-type=module - "$ROOT" "$launch_pid" <<'NODE'
import fs from 'node:fs';
const [root,pid]=process.argv.slice(2);
const {sameProcess,processIdentity}=await import(`${root}/backend/processIdentity.js`);
try {
  const identity=JSON.parse(fs.readFileSync(`${root}/logs/llama-server.pid.identity`,'utf8'));
  process.exit(sameProcess(identity.guard,processIdentity(Number(pid)))?0:1);
} catch {process.exit(1);}
NODE
    then registered=true;break;fi
    kill -0 "$launch_pid" 2>/dev/null || break
    sleep 0.05
  done
  if [[ "$registered" != true ]]; then
    # Terminate the shell's own background job, not an arbitrary recycled PID.
    kill %1 2>/dev/null || true
    echo "Owned runtime registration failed" >&2;exit 1
  fi
else
echo "$launch_pid" > "$PID_FILE"
CHLOQ_REGISTER_AUTH_FILE="$AUTH_FILE" "$NODE_BIN" --input-type=module - "$ROOT" "$launch_pid" <<'NODE'
import fs from 'node:fs';
const [root, pid] = process.argv.slice(2);
const { processIdentity } = await import(`${root}/backend/processIdentity.js`);
fs.writeFileSync(`${root}/logs/llama-server.pid.identity`, JSON.stringify({...processIdentity(Number(pid)),authFile:process.env.CHLOQ_REGISTER_AUTH_FILE}), { mode: 0o600 });
NODE
fi
echo "Started CHLOQ $TIER model server as PID $(<"$PID_FILE"). Log: $LOG_FILE"
