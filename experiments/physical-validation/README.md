# CHLOQ one-command physical validation kit

Private companion to exact CHLOQ source `b8280798a811ac9e77440c7803a8c113903acef0` and [private preview archive](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055808134/artifacts/16164782590). Use a trusted checkout of the kit. No imports from your actual CHLOQ data, no providers, purchases, downloads, license changes, or publication. This is not itself a qualified alpha.

## Run one command on a physical Linux host

Download the private artifact, check its published hash, and unzip the outer wrapper. Supply the absolute path to the inner `chloq-local-preview.tar.gz`. Node 18.19+ and Linux are required. No administrator privileges are needed for the kit; sensors and native process-control support must already be accessible.

```bash
node experiments/physical-validation/validate.mjs /absolute/chloq-local-preview.tar.gz
```

This verifies the exact archive SHA-256 and complete manifest, uses a clean scratch profile, and reports genuine telemetry. It does not execute a model or deposit files in the main app. Inspect `hostCandidate`, `temperatureC`, `hardwareReason` and `availableMb`. A successful read-only command is not hardware admission. This candidate does not qualify Windows natively; do not assume a Windows/WSL or hosted VM reports the real CPU die just because the machine claims a model name.

When a maintained host is authorized, the registered SmolLM3 3B weights are installed and verified under your chosen model root, and the reviewer has supplied a reference executable SHA from a separate trusted source, use:

```bash
node experiments/physical-validation/validate.mjs /absolute/chloq-local-preview.tar.gz --native /absolute/reviewed-llama-runtime /absolute/model-root EXPECTED_RUNTIME_SHA256
```

The model's expected relative path is `3b/smollm3-3b-q4_k_m.gguf`, registry SHA-256 `8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e`. It refuses unverified bytes, missing/hot telemetry, insufficient memory, held runtime identity, a pre-existing local model listener, or mismatch in the note/model/policy. The normal app independently performs ongoing hardware, privacy, request and ownership checks; this kit never creates an exemption. Preflight matching to a caller-supplied runtime SHA is not publisher approval or proof of the executable that later ran. Use stable reviewed files/dependencies and an isolated environment. Ctrl+C/SIGTERM requests shutdown of the owned app; don't kill unrelated processes or delete unresolved native-owner evidence. Abrupt power loss cannot be caught. Inspect printed scratch only privately.

## What a result proves
The optional run exercises an exact synthetic saved-note revision and prior strict rule over real localhost HTTP with an issued interaction and elapsed limit of 45 seconds. It is a first diagnostic, not visible browser acceptance, independent process identity, native cancellation/cleanup, OS no-egress certification, warm/cold paired benchmark or full held-out proof. It never sets the certification field to ready. Full acceptance uses the [native prose runbook](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba81/experiments/saved-note-quality/NATIVE_PROSE_GATE.md) on the same admitted setup and the fixed direct-versus-routed baseline.

Earlier `3/4`: the reference model included the 12 kg crate despite seeing the correct saved source; retrieval was not the defect. The private [opt-in typed route](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48045694204/job/147406154527) enforces integer-gram bounds for explicitly structured saved records and rejects stale revisions or non-typed input, not natural-language interpretation. Keep prose independent, don't turn it into constraints silently, and compare strict/inclusive and stale-revision cases. No unsupported claim that the prose error is fixed.

## Tests that do not need physical temperature
Run `node experiments/physical-validation/thermal_simulation.mjs /absolute/exact-source-checkout` to exercise the actual in-process planner and hardware policy with injected readings, without model/provider dispatch. This does not enable simulation in a running app or certify a device. The test also reports the separate unmodified host telemetry. Available without real model heat: strict typed arithmetic, routing contracts, package integrity, UI, note storage/rollback, shutdown and network observations of the model-free app. The current production native launcher and even the production graph/structured HTTP paths have deliberate hardware checks; exercise independent logic rather than tuning away those checks.

## Alternate hardware
No third already-authorized host was found. A possible rental is [phoenixNAP's physical Intel s2.c1.small](https://phoenixnap.com/bare-metal-cloud/pricing), listed at US$0.17/compute hour before extras, location and taxes. [Billing](https://phoenixnap.com/kb/phoenixnap-bare-metal-cloud-billing-models) has a one-hour minimum; powering off does not stop hourly billing. Verify actual sensor/cgroup visibility under the ordinary Linux account *before* transferring private material, and obtain explicit approval for quote, time cap and teardown. Nothing was provisioned or transferred.


## Verification receipts
- [Exact kit preflight build](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48058092047/job/147448740990) rebuilt and verified the pinned archive. The genuine run observed 7069 MiB allocatable and no CPU temperature, refused native before app startup, and rejected a modified archive before executing any unpacked file. Optional runtime/model were not installed there; no inference ran.
- Same run passed two thermal fixture/real-readback checks and 32 focused thermal, graph and context tests. In the in-process simulation 45°C allowed local planning, 85°C/93°C or missing/invalid/unavailable-provenance values blocked it, and a fresh 42°C restored eligibility. No simulated measurements flowed into native launch.
- Four locally run `node --test experiments/physical-validation/native_note_trial.test.mjs` cases passed: correct exact synthetic protocol, rejection of the incorrect 12 kg endpoint, wrong-scope cancellation before worker request, and unready refusal before note creation. This only verifies the harness using its isolated mock HTTP service. The positive real-model path remains unverified.
