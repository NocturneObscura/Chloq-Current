# CHLOQ Gate 1: first real-model run

Use a supported physical Linux computer with genuine CPU thermal telemetry and live memory accounting. This checklist does not authorize inference. The two pre-run tools are read-only and make no model calls.

## 1. Observe the real host and check frozen files

In the pinned CHLOQ checkout, with the intended local runtime/model configuration:

```sh
uname -s
node -p 'JSON.stringify({node:process.version,minimum:require("./package.json").engines.node})'
git rev-parse HEAD
git status --porcelain
node scripts/paired_inference_preflight.mjs
printf 'preflight exit: %s\n' "$?"
```

Continue reviewing only on Linux, with a supported Node version, the intended clean commit, genuine non-null RAM and CPU temperature, and hardware PASS. Confirm enough RAM for the exact registry tier; a general hardware PASS is not a model-fit check. On the host-readiness branch the cgroup observation is exposed directly in `observations.memoryConstraints`; do not infer controller failure merely from a missing root `memory.max`. Missing real telemetry, selected model unavailable, a null/mismatched runtime digest, any runtime hold, or an unknown provenance stops the run. Never substitute simulated temperature, permissive admission, another unowned process, or a cloud route.

The preflight **always** reports BLOCKED and exits 2 by design. Its per-gate observations identify blockers; neither hardware PASS nor absence of a known runtime hold proves operational qualification. Positively verify approval for the exact owned executable and dependencies, registry GGUF, and production startup/ownership/Stop/cleanup path.

Separately, run the optional local helper from a trusted copy:

```sh
node /path/to/verify-pins.mjs /path/to/preregistered-pins.json
```

The manifest is a nonempty array of objects with `id`, `path`, and independently recorded lowercase `sha256` fields. Relative paths are interpreted from the manifest directory. Include the reviewed executable, GGUF, fixtures/oracle and any separate runtime/settings/template artifacts. Keep local paths and the manifest out of Git. A mismatch or unreadable pin stops the run; do not regenerate an expected hash from the unexpected file. MATCH proves bytes only, not provenance, host qualification, or a model result.

## 2. First eligible action

Freeze both clean commits and the single treatment, exact model/runtime/templates/settings and fixture identities, 45,000 ms whole-request budget, and counterbalanced cold/warm order before seeing outputs. Then follow the [frozen native prose runbook](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba8133f850a15981026738fc3b008db6ba52/experiments/saved-note-quality/NATIVE_PROSE_GATE.md): synth fixtures, fresh local profile, empty keystore, Local Only, no web and no cloud through the real app. Start with Indigo strict (`Fern` only), capture template and worker edges independently, and record real latency, egress and owned cleanup. One correct diagnostic does not close the gate. If a prerequisite is unavailable, record its exact blocker and stop, with zero model calls.
