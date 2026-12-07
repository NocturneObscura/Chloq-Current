# CHLOQ engineering workflow

Reviewed: 2026-10-09. Applies to this checkout and reviewed mirror. Follow
[AGENTS.md](AGENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md),
[SECURITY.md](SECURITY.md) and [docs/DOCUMENTATION_POLICY.md](docs/DOCUMENTATION_POLICY.md).

## Intake and inspection

Start with [current project context](docs/CONTEXT_CURRENT.md), then follow the
domain evidence. The documentation gate requires this entrypoint and its scope
sections; it cannot prove an agent read them or understood every conversation.

Routing, complexity and training intake additionally requires
[the recovered training ledger](docs/ROUTING_TRAINING_RECONCILIATION_2026_11_23.md).
Existing experiments and datasets must be reconciled before proposing a new
classifier or claiming a model is trained, untrained or connected to routing.
Separate documented historical runs from runnable weights and verified metrics.

1. Confirm the current request: explanation/diagnosis is not authorization to
   mutate external systems. Old chats and AI suggestions are context only.
2. Inspect `git status --short`, relevant diffs and existing owned jobs before
   starting work. Preserve other agents' edits and unrelated files. Do not start
   duplicate inference, downloads or heavy verification alongside a model trial.
3. Read canonical documentation and the linked implementation/tests; use `rg`
   for scoped discovery. Validate current hardware, model/runtime identity and
   experiment gates rather than trusting old measurements.
4. Keep laptop-first reasoning/infrastructure work distinct from future universal
   deployment, product-site work and Laya-Lab ownership. Check applicable agent
   instructions. Do not broaden the task merely because broad tools are available.

## Implementation and review

Make the smallest coherent change in active paths. Add a regression for a
reproduced failure where practical. Keep types, unknown values, private policy,
dependency integrity and failure states explicit. Preserve the ledger,900 MiB
physical floor,85°C ceiling and180-second execution ceiling.

Do not edit old snapshots as active implementation or train/change another
agent's lab implicitly. Preserve model originals, rollback tag `v3.0.1`, secrets
and unrelated work. No broad deletion, generated-code execution or unrequested
push/publication. Review diff content for secret/private data before checkpoints.

When a documented module changes, update the relevant canonical document and
review the source fingerprint baseline as described in the documentation policy.
Fingerprints detect drift; refreshing them without reviewing semantics is not
compliance. The check must not silently rewrite files or promote a model.

## Verification

For issued worker correspondence reviewed2026-11-08, run:

```bash
node --test tests/issued-task-binding.test.mjs tests/issued-task-http.test.mjs tests/issued-graph-binding.test.mjs tests/interaction-context-binding.test.mjs tests/interaction-context-http.test.mjs tests/shared-budget-http.test.mjs tests/shortcut-prior-context.test.mjs tests/private-history-fidelity.test.mjs tests/private-prior-context.test.mjs tests/project-memory-execution-http.test.mjs
CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/issued-task-browser.mjs /new/public/artifact/directory
```

Preserve actualHTTP RED wrong-description dispatch and wrong-family greeting
completion, then verify every changed instruction/policy field refuses before
worker/search/credential audit and preserves correct retry. Test exact false/null/
unknown/empty aliases, raw1MiB escaped-description boundary, private genuine-prior
and exact-current text, complete atomic graph/descriptor partition, no plaintext
retention, task-ID/key independence and cancel/expiry erasure. Existing graph,
standalone, memory and deadline guarantees remain; do not weaken them for fixture
compatibility. Positive HTTP helpers must echo the actual published worker fields.
The memory probe is explicitly armed after planning so its real context-mutation
race still executes; clock tests now issue their local worker instead of changing
an issued cloud lane. The browser check runs actual normal/followup/private HTTP
handshakes with synthetic model transport. No model usefulness or full image/
dependency/result provenance follows. Run canonical/mirror full suites serially.

For inspected-source note drafts reviewed2026-11-08, run:

```bash
node --test tests/source-note-draft.test.mjs tests/project-memory-frontend.test.mjs tests/search-source-view.test.mjs tests/frontend-source-inspection-run.test.mjs tests/project-memory-http.test.mjs tests/project-memory-execution-http.test.mjs tests/project-memory-store.test.mjs
CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/source-draft-browser.mjs /new/public/artifact/directory
```

The draft browser harness uses real frontend/backend/HTTP/disk in an isolated
temporary store, forbidden native/outbound preload and synthetic task APIs only.
Pin approval-on-edit, beforeMutation/render revocation before transport, explicit
null-revision target loading, complete source fields/unapproved blank note, dirty/
editing/repeated refusal, multibyte/escaped-record and widget-normalization limits,
source/project/private/selection/close/reload revocation, current-revision save,
foreign409 without rebase, and held acknowledgement after actual commit followed
by abort/reload. Exercise save/edit/delete/restart with exact source/hash and no
browser cache. Compare same manual three-field preparation with one explicit
prepare action, excluding common opening/curation/approval/save; this is a scripted
workflow comparison, not measured human effort or model usefulness. Preserve all
RED artifacts; a syntax-error first run is not a product regression proof. Run
source-inspection browser checks as well, then fresh final review and serial full
source/mirror gates. No copy alone is a Saved acknowledgement or chat selection.

For source inspection reviewed2026-11-08, run:

```bash
node --test tests/search-source-inspection.test.mjs tests/search-source-view.test.mjs tests/search-source-http.test.mjs tests/frontend-source-inspection-run.test.mjs tests/search-evidence-association.test.mjs tests/search-evidence-http.test.mjs tests/evidence-prompt.test.mjs tests/privacy-frontend.test.mjs tests/project-memory-frontend.test.mjs tests/local-release.test.mjs tests/local-release-smoke.test.mjs
CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/search-source-browser.mjs /new/public/artifact/directory
```

The browser harness needs an installed Playwright package and Chromium; its module
selector defaults to `playwright`, and `CHLOQ_BROWSER_EXECUTABLE` defaults to
`/usr/bin/chromium`. It runs actual frontend code in sandboxed Chromium with
synthetic APIs and blocks unexpected outbound/source-URL/project-note requests.
Keep this separate from actual isolated-backend HTTP transport fixtures and
native model evaluation. Test real module setup/failure, exact inert hostile text,
origin task, valid evidence with unavailable model, private/wrong-task rejection,
normal next-turn retention, explicit clear, reload/no storage/history, delayed
reset/project transitions and private entry/exit. That inspection checkpoint
predates the Stop request control documented below.
Pure tests pin exact65536-byte aggregate admission, whole refusal, pending/clear
charge release, duplicate acceptance and multibyte per-field bounds. Actual HTTP
checks pin HTML/API branch, shared timestamp across local/cloud/both fallback
directions, no extra retrieval and inspection-only overflow preserving generation.
Review new module inventory and BOTH preview path allowlists. Source/mirror full
suites remain sequential. These are source-inspection mechanics, not source truth,
model usefulness, durable source capture or target-laptop qualification.

For source pairing and whole-evidence admission reviewed2026-11-08, run:

```bash
node --test tests/search-evidence-association.test.mjs tests/evidence-prompt.test.mjs tests/search-evidence-http.test.mjs tests/gemini-fallback-rotation.test.mjs tests/hybrid-context-http.test.mjs tests/empty-evidence-fallback.test.mjs tests/reliability.test.mjs tests/invocation-http.test.mjs tests/privacy-http.test.mjs tests/shared-budget-http.test.mjs tests/project-memory-execution-http.test.mjs
```

Use public fake result containers and structured API rows only. Test missing
neighbors, duplicate/nested/unclosed fields, quoted attributes, raw/RCDATA/inert
contexts, ASCII versus NBSP separators, malformed redirects, bounded API fallback,
exact12000/+1 UTF8 evidence bytes and complete Unicode/escaped row suffixes.
Actual HTTP overflow controls must observe zero final-generation, credential
and nativeHTTPS dispatch, with a normal positive audit, private no-search and
abort-during-body controls. Preserve original RED reviewer reproductions and
record post-fix outputs separately. Run source and mirror full suites serially.
These are synthetic transport tests; no live-search coverage or model answer
quality follows. No frontend behavior changes in this prerequisite repair.

For Gemini fallback-pool parity reviewed2026-11-08, run:

```bash
node --test tests/gemini-fallback-rotation.test.mjs tests/hybrid-context-http.test.mjs tests/empty-evidence-fallback.test.mjs tests/invocation-http.test.mjs tests/privacy-http.test.mjs tests/keystore-corruption-http.test.mjs tests/shared-budget-http.test.mjs tests/project-memory-execution-http.test.mjs
```

Use only isolated fake encrypted keys and forbidden-native/provider fixtures.
NVIDIA uses nativeHTTPS by default: the new fixture explicitly blocks that API;
fetch interception alone is insufficient. Verify healthy second-key recovery,
request/stored/environment order and dedup, identical full context/evidence,
empty/capped first outputs, all-keys-before-NVIDIA ordering, honest unavailable
model/executor labels (including web), expiry and abort before later dispatch.
Corrupt-store503/private zero-credential controls need a positive ordinary
credential-audit control. These are actual HTTP software tests with synthetic
transport, not native/cloud inference or live provider reliability measurements.


For explicit historical import reviewed2026-11-06, run:

```bash
node --test tests/project-memory-import-schema.test.mjs tests/project-memory-import.test.mjs tests/project-memory-import-cli.test.mjs tests/project-memory-store.test.mjs tests/project-memory-export.test.mjs tests/project-memory-leases.test.mjs tests/project-memory-commands.test.mjs tests/local-release.test.mjs
node scripts/import_project_memory.mjs --help
```

Compare moved pure predicates/error identity against their reviewed predecessor.
Keep exported assertions separate from fresh user consent; never compute approval
inside the CLI or import into an existing target. Verify strict captured bytes,
new identities, exact note/source retention, private/approval zero-I/O, correct
historical-deletion behavior and original/export preservation. Exercise competing
empty directories, cooperating stage writes between prepared/buffer capture,
marker/file/directory sync and unlink boundaries, final closes, copied inode/
mode/content changes, cleanup hold/replacement/byte changes and partial cleanup.
Before marker release every failure must leave final data blocked or absent;
after release complete-but-uncertain data must never be reblocked/rolled back.

Acceptance also requires real Chromium/HTTP/disk reopening of imported records,
source inspection, explicit edit approval, deletion and clean server restarts,
with no automatic read/selection/model request. Use public temporary fixtures;
forbid native/provider dispatch rather than inventing inference or hardware.
Then test the delivered CLI from a pinned extracted preview, with the new shared
schema/path modules in its allowlist. This does not qualify model recall or
same-root crash recovery. Usage/retention: [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md).

For issued structured-operation authority reviewed2026-11-05, run:

```bash
node --test tests/issued-graph-binding.test.mjs tests/shared-budget-http.test.mjs tests/interaction-context-binding.test.mjs tests/interaction-context-http.test.mjs tests/shortcut-prior-context.test.mjs tests/graph-http.test.mjs tests/project-memory-execution-http.test.mjs
```

Preserve exact bound250cm conversion while rejecting500cm substitution on both
routes before claim, including model/greeting escape by omitted selectors.
Check object-key reorder versus ordered-array/field changes, malformed/bounded
graphs, atomic publication, independent private commitments and key expiry.
Normal/private token/one-marker/no-prior rules, planned/new image/dependency/web
exclusions, correct model/task/graph retry, shared one-attempt and original
duplicate/cancel/deadline statuses must remain. Memory model graph rejection is
now403 at unissued authority, rather than downstream400 after consuming its task;
verify the original memory worker still succeeds. Raw fixture HTTP events are
not provider/tool/ledger activity; do not assert no HTTP records after an HTTP
refusal. Synthetic results do not establish model quality or hardware admission.

For explicit memory preservation reviewed2026-11-05, run:

```bash
node --test tests/project-memory-export.test.mjs tests/project-memory-store.test.mjs tests/project-memory-leases.test.mjs tests/project-memory-snapshots.test.mjs tests/local-release.test.mjs
node scripts/preserve_project_memory.mjs --help
```

Use public temporary fixtures for authentic abandoned/live-owner controls,
source/root/marker drift, exact note/source retention, private zero-I/O,
overlap/overwrite refusal, incomplete write/sync/close/rename retention and final
mode/inode/content/inventory races. Test the allowed CLI delivery path in release
fixtures, then smoke the committed command from an isolated extracted preview.
No test opens real notes/credentials or authorizes stale-lock reclamation. The
inert export preserves one observed project; activation/restart recovery remains
a separate unfulfilled gate. Usage/retention: [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md).

Also preserve usability of a different sibling store when output is mistakenly
nested inside it. Configured/default memory paths must refuse before I/O;
ancestor store/recovery marker presence (including nonregular entries and stat
errors) refuses before mkdir without reading its body. Do not represent this
bounded discovery guard as atomic identification of every possible data root.

Credential recovery refusal reviewed2026-11-05: use only isolated fake key pairs:

```bash
node verify_part_b.mjs
node --test tests/keystore-corruption.test.mjs tests/keystore-corruption-http.test.mjs tests/keystore-migration.test.mjs tests/privacy-http.test.mjs tests/invocation-http.test.mjs tests/frontend-failures.test.mjs
```

`verify_part_b.mjs` now imports the shipped backend module; the historical root
`keyStore.js` remains unchanged and is not active verification authority. Check
original bytes/no reset on malformed/read failures, strict text/schema/version
checks before migration, valid legacy/unknown-provider preservation, all three
credential HTTP routes and visible failed removal. Keep a positive credential-
audit control when changing filesystem access, so zero-attempt privacy checks
cannot pass because the audit stopped observing reads. Synthetic tests do not
establish general recovery, key-pair atomicity or hostile-filesystem safety.

For project records reviewed2026-11-02, run:

```bash
node --test tests/project-memory-store.test.mjs tests/project-memory-commands.test.mjs tests/project-memory-http.test.mjs tests/project-memory-frontend.test.mjs
node --test tests/project-memory-context.test.mjs tests/privacy-boundary.test.mjs tests/nvidia-transport.test.mjs tests/ollama-provider.test.mjs
node --test tests/project-memory-snapshots.test.mjs tests/project-memory-leases.test.mjs tests/shared-interaction-budget.test.mjs
node --test tests/project-memory-invocation.test.mjs tests/project-memory-execution-http.test.mjs
node --test tests/project-memory-chat.test.mjs tests/project-memory-selection.test.mjs tests/project-memory-sizing.test.mjs
```

Use temporary dedicated data/credential roots for HTTP/browser fixtures. Never
open a live credential store or project vault merely to verify docs. A passing
records/store test does not establish model recall; retained lock/staging recovery
and qualified recall/template/hardware admission remain separate release gates.
The2026-11-03 selected-chat lifecycle tests verify descriptor/key boundaries,
metadata-only selection across record close, mutation-before-transport resets,
late plan/worker rejection, old-token cancellation and new-run ownership.
Actual browser evidence must include selected planning/worker/cancel HTTP, the
same disk revision, retained badge on collapse, inert source provenance, edit
invalidation during a pending probe, no stale reply/history and reload without
auto attachment. Fixture output is synthetic, never model recall.
The2026-11-03 HTTP/gateway fixtures capture the same selected reference at actual
template probing and every inference stage, using synthetic transport only.
Check precise overflow/local-refusal responses and writer release on failed
unpublished planning, zero cloud/key/search calls, omitted echoes, stale mutation
during a pending probe, model-omitted greetings and strict chunk-split UTF8.
These checks never qualify model recall or laptop admission.
For the actual panel, verify save/restart/correction/delete, collapse clearing,
project/private changes during pending work, no automatic read after reload,
and inert markup/source display with public fixtures and dedicated temporary
data. Both actual HTTP routes and disk must participate; intercepted synthetic
answers alone cannot establish persistence. Identify whether hardware is real
or synthetic and keep model-recall claims separate.

For the selected structured-tool handoff (reviewed2026-11-02), run the
context-fidelity frontend and final-answer-memory suites. A real browser check
must use both actual HTTP endpoints, preserve the genuine-history400 guard and
identify any synthetic hardware observations. A deterministic conversion does
not establish native model readiness, reasoning quality or memory recall.

Run from the root checkout:

```bash
npm run docs:check
node --test tests/local-access.test.mjs tests/privacy-boundary.test.mjs
npm test
```

Choose additional scoped tests from the architecture/security code map. The
example scoped command is not a substitute for the relevant regression suite.
`npm test` runs the top-level contract scripts and node test inventory. Tests may
spawn owned dummy processes/loopback servers with synthetic data; never replace
fixtures with private prompts or live paid providers.

Mirror only verified files into `CHLOQ 3.0/chloq/`, preserving unrelated existing
differences. Run its documentation check and appropriate/full suites separately:

```bash
npm --prefix 'CHLOQ 3.0/chloq' run docs:check
npm --prefix 'CHLOQ 3.0/chloq' test
git diff --check
git status --short
```

Run heavy suites serially when resource contention would interfere with evidence.
Counts can differ because existing source/mirror inventories differ. Never claim
complete repository parity from equality of a few changed files. On a failing
test, preserve the failure, reproduce/diagnose it and rerun after an actual fix.
A passing retry alone does not establish that an intermittent bug was fixed.

## Local operation

Asset locations reviewed2026-11-03: set explicit absolute CHLOQ_MODEL_DIR and
CHLOQ_LLAMA_BIN consistently for the server and setup scripts. Unset model root
means source/models; the manifest runtime remains the fallback. Empty overrides
refuse, and assets must not overlap credentials/notes/source internals. Do not
move active operational ownership state or infer qualification from path setup.
Run `node --test tests/model-assets.test.mjs tests/model-assets-integration.test.mjs`
and owning readiness/launcher/guard/native/selected-memory tests for path changes.
Integration uses temporary public GGUF-header files, pinned synthetic hashes,
stub curl and owned fixed dummy processes; no real model/network download.
Verify all6tier paths, split companions, doctor redaction, invalid-before-write,
wrong hash retaining .part, shell metacharacters as data and exact owned argv.
The normal artifact verifier hashes actual large assets only when explicitly run;
doctor never substitutes for it or for runtime/model role qualification.


Run `npm run --silent doctor -- --json` for a no-launch selected3Blocal setup observation,
or `npm run --silent doctor -- --tier 7B --json` for another declared tier.
`npm run doctor -- --profile app` checks the narrower application prerequisites.
Local exit2means missing/unverified/unqualified prerequisites; exit1is invalid
input/collection; application-scope exit0does not qualify inference. Diagnostic
JSON has no raw configured paths/credentials and creates no report file unless
the operator redirects output. Use explicit separate artifact verification and
qualification; do not run the bulk downloader to make a diagnostic look green.
Relevant regressions are `tests/readiness-report.test.mjs` and
`tests/doctor-cli.test.mjs`. The new CLI is documented alongside
[backend/readinessReport.js](backend/readinessReport.js).

`npm start` starts the loopback application; `npm run start:tools` additionally
sets `CHLOQ_ARCHITECTURE_V2=1`. Physics tools need their separate flag. A code
edit is not a rollout: inspect the actual running server/configuration before an
authorized scoped restart. Use an unused loopback port for an owned synthetic
test server. Do not terminate another process or alter its configuration.

`npm run models:verify` checks registered artifacts against their expected hashes;
readiness/verification is not reasoning quality or safe load admission. Inspect
download scripts and budgets before explicitly authorized downloads. Known
runtime launch holds can legitimately block model use despite installed files.
Never override those holds merely to make the UI appear functional.

The fixed public [scripts/candidate_live_soak.mjs](scripts/candidate_live_soak.mjs)
uses one parent-death-guarded owned server, in-process bounded HTTP/body reads,
physical/thermal observation and identity-checked confirmed cleanup. Unconfirmed
cleanup retains public recovery metadata and halts; repeated tools do not qualify
native reasoning. See [docs/OWNED_LIVE_SOAK_2026_10_11.md](docs/OWNED_LIVE_SOAK_2026_10_11.md).

## Experiments and acceptance

Freeze public synthetic prompts, category-sensitive rubrics, sampler, seed,
template, context/batch/KV/output caps and stop rules before execution. Separate
developmental/seen fixtures from an independent holdout; inspect contamination
history. Inspect existing jobs, pinned artifact provenance and physical/thermal
admission before each bounded experiment. No model overlap or safety bypass.

Measure load, prefill, decode, whole-request latency, physical lows, peak RSS
where available, temperature and actual output correctness. Mark missing counters
unknown. First stdout and slot tokens/sec are not automatically sustained final
answer throughput. Capped output without a final answer is incomplete, not a
successful reasoning result. Tool completion is not model reasoning performance.

If blocked, continue independent useful code/diagnostics instead of RAM polling
or unsafe retries. A host safety failure halts the affected workload; verify owned
cleanup. New models/runtime settings require separate protocols and qualification,
not retroactive edits to hide a failed frozen arm.

Consult [docs/LAPTOP_CORE_ACCEPTANCE_PLAN.md](docs/LAPTOP_CORE_ACCEPTANCE_PLAN.md),
[docs/MODEL_RD_ACCEPTANCE.md](docs/MODEL_RD_ACCEPTANCE.md) and
[docs/RUNTIME_RECOVERY_2026_10_08.md](docs/RUNTIME_RECOVERY_2026_10_08.md).
Passing code tests or a deterministic live check does not establish fresh50-case
model quality, planner fidelity, sustained memory envelopes or fast9B. Record
passed, failed, blocked and untested gates explicitly before any release decision.

Before packaging changes, run
`node --test tests/local-release.test.mjs tests/local-release-smoke.test.mjs`.
Verify committed allowlist-only output and uncommitted/bait exclusion, same-commit
archive reproducibility, invalid-before-write, unknown/symlink/hardlink/mode-race
refusals, expected-hash versus unauthenticated consistency, and clean unpack plus
actual loopback HTTP/notes restart/private refusal. Native/outbound transport is
forbidden in the smoke; its greeting is a deterministic utility, not model recall.
After the reviewed implementation is committed, `npm run package:build -- --out
/absolute/new-directory` builds that HEAD only. Keep its build receipt separately,
check archive SHA before extraction, and verify a fresh payload with the receipt's
manifest SHA. Inspect the actual file inventory before distribution. Do not
publish/install/update merely because code-only package tests pass; operational
state/recovery/schema/key-pair/qualified-model beta gates remain incomplete.

## Handoff and release

Summarize changed files, actual checks/outputs, measured improvements, failures,
remaining blockers and whether acceptance is complete. Preserve reviewed local
checkpoints only within current authorization; do not stage unrelated edits,
credentials, private requests or model binaries. Do not push without direction.
Do not claim continuous/background activity from reminders or inactive gaps.
Documents must distinguish implemented, tested, experimental and planned work.

## Cloud memory-envelope validation

For the opt-in developer profile reviewed2026-11-07, use
[scripts/run_constraint_profile.mjs](scripts/run_constraint_profile.mjs) and
[scripts/lib/constraint_profile.mjs](scripts/lib/constraint_profile.mjs).
[docs/CONSTRAINT_PROFILE.md](docs/CONSTRAINT_PROFILE.md) specifies actual
4GiB/no-swap/2or4CPU controls, software-versus-kernel evidence, separate tiny OOM
control,90s workload/10s control deadlines and exact-owned cleanup. Run the
contract/CLI regressions, then real2/4CPU and supervisor-interruption checks.
Missing counters, softwareOOM, evidence-write uncertainty or cleanup uncertainty
cannot become PASS. Repeated signals cannot interrupt bounded cleanup. Retain
stopped containers when mandatory evidence cannot be saved and disclose their
IDs; do not broad-prune or promise SIGKILL/daemon-failure recovery. This command
is developer-only and absent from the code-only preview. Full source/mirror
suites remain software evidence; no native qualification follows.


The isolated Phase 1 branch tests conservative Linux cgroup-v2 capacity in a
real 8GiB/no-swap container. This is a cloud kernel-cap diagnostic, not laptop
speed, thermal, native-model or reasoning acceptance. Missing host sensors still
block inference. Source/mirror test fixtures explicitly mock hwmon enumeration,
physical readings and cgroup state only inside synthetic tests. The launcher
ownership fixture uses a small fixed Python executable, preserving the production
32MiB identity-hash ceiling. Linux process-tree tests use proc stat parent IDs
where task/*/children is absent. Diagnostic preflight reports a missing Fedora
platform profile as null, leaving native admission blocked.

Approximate pi-root live fixtures declare an absolute 1e-12 tolerance, consistent
with their IEEE754 contract. Exact decimal fixtures still require exact output;
trailing claims, nonfinite values and wrong execution identities reject. This
corrects a one-ULP false failure without retroactively accepting old runs.

## Shared-interaction-budget experiment — 2026-10-29

The frozen protocol at checkpoint569353c precedes implementation. Preserve its
spec, plan, fixture hashes and all failed evidence. The root experiment report
records actual baseline/candidate timings and separate exact-clock regressions.
The primary observer's2ms alignment window is an assumption, not a measured
error bound; do not use its late-dispatch counter alone as acceptance.

Reproduce the primary comparison with the same frozen fixture scripts:

```bash
node tests/fixtures/shared-budget-experiment.mjs /path/to/archived-828e21c baseline /new/path/baseline.json
node tests/fixtures/shared-budget-experiment.mjs /path/to/candidate candidate /new/path/candidate.json
node --test tests/shared-interaction-budget.test.mjs tests/shared-budget-http.test.mjs tests/shared-budget-preparation.test.mjs tests/shared-budget-native-lifecycle.test.mjs
```

Use a new output path; preserve earlier failures. Baseline archive must contain
its actual source plus the unchanged frozen fixtures. Synthetic hwmon, clocks,
transport and native identities are test-only, with no model download or paid call.
The100+100+100ms positive control must complete;200+200+200ms remains a boundary
case. Report HTTP response, activity, fixture exit and ledger state separately.
No new conversation-aware planning implementation is authorized by this increment.

## Context-fidelity research — 2026-10-29

Protocol freeze3947e86 precedes product edits and transport observations. Keep
its spec, plan, new30public cases, primary mocks/script and independent reviews
immutable. Existing six pilots and public exploratory50 are preserved; neither
is relabeled the missing30 corpus or fresh holdout. Seeds17/29/43 are new fixed
choices, and deterministic replay labels are not independent model samples.

```bash
node tests/fixtures/context-fidelity-experiment.mjs /path/to/archived-3e16873 baseline /new/path/baseline.json
node tests/fixtures/context-fidelity-experiment.mjs /path/to/candidate candidate /new/path/candidate.json
node --test tests/conversation-context.test.mjs tests/conversation-context-http.test.mjs tests/context-fidelity-frontend.test.mjs
```

The archived baseline must contain actual3e16873 backend/scripts/package plus
its provider/hardware fixture dependencies and unchanged frozen context fixtures.
Use NEW output paths. Primary results measure received-history role/order/content
transport only; do not score the fixed synthetic response as intent or reasoning.
Actual HTTP elapsed/call counts/request bytes are not native inference resource
measurements. Native context refusal reports NOT_REACHED rather than a match.

Four-arm intact/decomposition/+critic/+deterministic-veto model comparison remains
BLOCKED pending runtime/model/sensors and a separately frozen executable/prompt/
token-accounting supplement. Total token ceilings do not establish identical
realized FLOPs. Fresh50 remains uncreated/unopened until independent authorship
and contamination screening after method/config selection. Stop this increment
without model downloads/training/paid calls/push/merge.

## Planning draft recovery — 2026-11-04

For composer lifecycle changes, run `node --test tests/planning-draft-lifecycle.test.mjs tests/image-upload-lifecycle.test.mjs tests/final-answer-memory.test.mjs tests/context-fidelity-frontend.test.mjs`. Public fixtures verify refused/failed planning retains text and attachment, accepted planning consumes only owned inputs, and privacy resets prevent restoration. These are software transport checks, not model quality.

## Exact browser history — 2026-11-05

Run `node --test tests/exact-browser-history.test.mjs tests/final-answer-memory.test.mjs tests/final-memory-partial-admission.test.mjs tests/context-fidelity-frontend.test.mjs tests/planning-draft-lifecycle.test.mjs tests/privacy-frontend.test.mjs tests/image-upload-lifecycle.test.mjs`. Preserve historical final-memory-cases.json; current expectations use final-memory-exact-cases.json. Verify exact UTF8 limits, visible refusal, no silent eviction, atomic paired admission, no private resurrection, and real browser fresh-conversation recovery. Worker/model fidelity is a separate gate.

## Execution history verification — 2026-11-05

Run `node --test tests/private-history-fidelity.test.mjs tests/privacy-http.test.mjs tests/conversation-context.test.mjs tests/conversation-context-http.test.mjs tests/shared-budget-http.test.mjs tests/model-invocation.test.mjs`. Check malformed/oversized refusal before transport and task claims, exact ordered private history at template/generation boundaries, 20-record/16384-byte edges, no credential/outcome access, and native token refusal without shortening. Synthetic fixtures do not qualify a runtime or establish model quality.

## Normal worker history — 2026-11-05

Run `node --test tests/normal-history-fidelity.test.mjs tests/hybrid-context-http.test.mjs tests/private-history-fidelity.test.mjs tests/project-memory-execution-http.test.mjs tests/final-worker-identity.test.mjs`. Verify exact role order, no flattened duplicate, compiler inputs, actual provider sequences, image retention/refusal, native token refusal and web evidence. The additive fixture intercepts native NVIDIA HTTPS; do not mistake its inert destroy implementation for cancellation evidence. Retain existing provider deadline/privacy suites and full source/mirror checks.

## Missing-evidence fallback — 2026-11-05

Run `node --test tests/empty-evidence-fallback.test.mjs tests/normal-history-fidelity.test.mjs tests/hybrid-context-http.test.mjs tests/evidence-prompt.test.mjs`. Require zero cloud calls after empty, failed or invalid-source retrieval plus local failure; require truthful no-attempt output. Preserve direct-local warning and initial-cloud refusal controls, and retain positive usable-evidence fallback.

## Whole dependency context — 2026-11-05

Run `node --test tests/dependency-context.test.mjs tests/normal-history-fidelity.test.mjs tests/private-history-fidelity.test.mjs`. Require exact full dependency text at template/generation boundaries, long tail constraints across provider switches, UTF8 byte-edge and HTTP/direct-private rejection before work. Run full source/mirror after reviewed fingerprint refresh.

## Paired inference adapter — 2026-11-05

Run `node --test tests/paired-inference.test.mjs tests/paired-inference-integration.test.mjs` and `node scripts/paired_inference_preflight.mjs` (expected exit2 with blocked readiness and zero model calls). Integration transport/hardware are synthetic while orchestrator/gateway/native ledger execute; do not call these real inference or quality results. Before a real study, qualify the exact runtime, freeze source/model/template/sampler/profile identities, supply trusted active admission, balance arm order/repetitions and grade independent public cases. Keep direct-versus-planned intact routing separate from full decomposition and historical memory ablations. No automatic publication.

Private-context eligibility: run `node --test tests/private-prior-context.test.mjs tests/privacy-http.test.mjs tests/privacy-frontend.test.mjs tests/context-fidelity-frontend.test.mjs tests/private-history-fidelity.test.mjs`. Require the no-history positive and real-prior/repetition/unavailable-model controls; native responses are synthetic in these tests.

## Interaction context commitments — 2026-11-05

Run `node --test tests/interaction-context-binding.test.mjs tests/interaction-context-http.test.mjs tests/private-history-fidelity.test.mjs tests/shared-interaction-budget.test.mjs tests/shared-budget-http.test.mjs tests/project-memory-execution-http.test.mjs tests/graph-http.test.mjs`. Check mismatch before claims/transport, correct retry, original staged prompt vs derived task, genuine private/tool prior modes, zero-prior compatibility, alternate graph refusal, repeated/role/Unicode/UTF8 edges, ephemeral key isolation/expiry cleanup and existing privacy/memory/deadline behavior. No actual model inference is demonstrated by synthetic transports. Overall execution queue and conditional GitHub gates: [docs/CHLOQ_EXECUTION_PLAN.md](docs/CHLOQ_EXECUTION_PLAN.md).

Context-free shortcuts: run `node --test tests/shortcut-prior-context.test.mjs tests/interaction-context-binding.test.mjs tests/interaction-context-http.test.mjs tests/shared-budget-http.test.mjs tests/graph-http.test.mjs tests/private-prior-context.test.mjs tests/project-memory-execution-http.test.mjs`. Verify direct/bound/forged-flag/repeated-prior refusals, zero-prior legacy/staged positives, no market search, graph schema bounds, private graph policy, no claim consumption and context-aware implicit greeting transport.

Public exposed pilot candidate: [protocol](docs/evaluation/paired-pilot-2026-11-05/PROTOCOL.md). Review semantic and format labels separately, preserve every scheduled support/failure outcome, and keep mechanism diagnostics separate from usefulness. Candidate hashes and a balanced schedule are not native qualification or final holdout acceptance.

## Stop request verification — 2026-11-08

Run `node --test tests/stop-request-frontend.test.mjs tests/context-fidelity-frontend.test.mjs tests/privacy-frontend.test.mjs tests/image-upload-lifecycle.test.mjs tests/final-answer-memory.test.mjs tests/frontend-source-inspection-run.test.mjs tests/source-note-draft.test.mjs`
and
`CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/stop-request-browser.mjs /new/public/artifact/directory`.
The latter runs actual frontend/backend HTTP with synthetic model/search
transports and isolated temporary keys/notes. Preserve the real absent-button
RED and the isolated worker-signal-omission mutation RED. Require exact worker
Chromium ERR_ABORTED plus server disconnect/provider abort before forwarding the
cancel POST, separately from explicit scoped cancellation. Between requests,
require cancel 200 and an unclaimed issued task's 409 INTERACTION_CANCELLED with
zero dispatch. Exercise late/reentrant ownership, current image-reader retention,
private/memory bindings, earlier source/note leases and history excluding the
interrupted pair. Cancellation is not native quiescence. The live-region notice
minor remains deferred. Review affected frontend fingerprints, mirror only these
reviewed changes and run full source/mirror suites serially.

## Image transport intake verification — 2026-11-08

Run `node --test tests/image-attachment.test.mjs tests/image-intake-http.test.mjs tests/image-upload-lifecycle.test.mjs tests/planning-draft-lifecycle.test.mjs tests/stop-request-frontend.test.mjs tests/privacy-http.test.mjs tests/normal-history-fidelity.test.mjs tests/http-contract.test.mjs tests/http-fallback-policy.test.mjs`
and `CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/image-intake-browser.mjs /new/public/artifact/directory`.
Preserve actual HTTP/browser REDs: SVG accepted but completed text-only, private
image planned200 then consumed before known refusal. Require whole canonical
encoding/pad bits, exact10MiB/+1, all five declared types, no-image aliases, strict
planning bool, preclaim/no-dispatch refusal and same-task correct retry. Synthetic
PNG-declared arbitrary-byte boundary inputs are transport checks, not valid-image
or vision-quality evidence. Workflow fixtures use complete public tiny PNGs;
fixture metadata must match returned bytes. Preserve source/private/memory/history
and Stop/new-reader ownership tests; rerun actual Stop browser after metadata
fixture updates. Verify both delivery allowlists include imageAttachment.js and
run full source/mirror gates serially after review/docs/fingerprints. No actual
vision, local runtime qualification, upstream complete-body cap or image-byte
correspondence is established.

Image final-review minors: the refused-SVG browser branch assigns its zero
planning count rather than measuring it; claim actual picker refusal/retained
draft, not an independently measured zero for that branch. Private zero-HTTP
counts are actually measured. Missing-helper failure is safe but its generic
choose-image hint should later distinguish reload/unavailable. Both are deferred.

## Intact image policy verification — 2026-11-13

Run `node --test tests/image-planning.test.mjs tests/image-intake-http.test.mjs tests/local-greeting.test.mjs`
and the image-intake actual-browser script. Preserve the actual HTTP RED showing
text-only helper dispatch, then require zero planner/validator calls, one exact
original task and full Gemini image input. Test greeting/structured/long Unicode
requests, prior roles and current-fact search evidence together with pixels.
Retain history+simulation refusal, pre-abort, explicit simulation and normal
text/private/memory controls. Review only the affected orchestrator fingerprint,
mirror reviewed files and run full source/mirror serially. Synthetic provider
responses establish transport policy, not actual vision quality.

## Image presence correspondence verification — 2026-11-13

Run `node --test tests/image-presence-binding.test.mjs tests/image-intake-http.test.mjs tests/issued-task-binding.test.mjs tests/shared-interaction-budget.test.mjs tests/shared-budget-http.test.mjs tests/graph-http.test.mjs`.
Preserve actual HTTP omitted-image and added-image200-beforefix REDs; require
403 without credentials/search/dispatch and correct same-task retry. Use cloud
text tasks, including task2, so local text-only refusal cannot mask an omitted
presence check. Test omitted-vs-empty mode, malformed/atomic publication, caller
mutation, private/graph veto, missing/nonboolean claim options, cancellation/expiry/
close and both HTTP claim families. Run actual image browser and existing Stop/
privacy/memory controls. Refresh only two affected runtime hashes, mirror reviewed
files and run appropriate full source/mirror serially. Image-byte substitution
and model usefulness remain separate.

Presence review minor deferred: sparse arrays supplied by trusted low-level
programmatic callers can retain an undefined slot because .some skips holes.
Current HTTP constructs only dense []/[1]; JSON null entries reject. This does
not authorize an unexpected image for a numeric issued task. Harden dense-array
validation later; do not claim all programmatic malformed arrays are rejected.

## Conditional credential view verification — 2026-11-13

Run `node --test tests/credential-view.test.mjs tests/credential-view-http.test.mjs tests/credential-view-frontend.test.mjs tests/keystore-corruption.test.mjs tests/keystore-corruption-http.test.mjs tests/keystore-migration.test.mjs tests/frontend-failures.test.mjs tests/http-contract.test.mjs tests/gemini-fallback-rotation.test.mjs tests/privacy-http.test.mjs tests/normal-history-fidelity.test.mjs`
and `node verify_part_b.mjs`. Run
`CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/credential-view-browser.mjs /new/public/artifact/directory`.
Keep actual stale-row HTTP200/wrong-key RED and detached old-provider row HTTP
RED distinct: the latter used an updated backend that prevented deletion. Pin
same-suffix keys, stale409/no writes, renewed user selection, strict metadata
before I/O, one-read masks/revision coherence, migration/missing-master/corrupt
preservation, failed writes, delayed list/Add/Remove responses, independent
same-provider new-input preservation and unchanged-input clearing. Corruption
probes supply a valid-shaped revision to reach corrupted-store checks; positive
callers obtain a fresh real revision. Do not weaken guards for old fixtures.
Refresh only three affected runtime hashes, mirror reviewed files and run full
source/mirror serially. The original review minor about indefinitely busy management fetches is
addressed by the Credential deadline verification contract below.

## Loaded-note Find verification — 2026-11-13

Run `node --test tests/loaded-notes-find.test.mjs` and the existing project-memory
frontend/selection/source-draft suites. Run
`CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/loaded-notes-find-browser.mjs /new/public/artifact/directory`
for actual sandboxed Chromium, HTTP and temporary-store coverage. Check literal
AND matching across only the four supported fields, metadata exclusion, inert
markup, 256/+1 query units and all32 notes. Pin exact hidden selection, draft and
approval retention, no filter-driven requests/callbacks/renders, current-snapshot
reapplication and project/privacy/close clearing. Keep missing-control RED receipts
separate from browser fixture timing failures. Use public fixtures only; this
verifies UI/lifecycle behavior, not human productivity, model recall or inference.

## Direct-cloud policy verification — 2026-11-13

Run `node --test tests/direct-cloud-policy.test.mjs tests/direct-cloud-policy-http.test.mjs tests/direct-cloud-frontend.test.mjs`
and the existing issued-task/image/history, fallback, privacy, selected-memory
and Stop suites. The ordinary positive must observe local planner/validator
transport under the same synthetic fixture where direct cloud observes none.
Exercise an actual cloud greeting, exact original request/history and complete
image, strict enum/mock/simulation refusals, sticky/current/history/ALS and
selected-memory conflicts before dispatch/store, hint forgery before claim and
correct retry, no-key/provider-failure unavailability and shared cancellation.
Keep ordinary unhinted stale-cloud greeting compatibility.

Run `CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/direct-cloud-browser.mjs /new/public/artifact/directory`
for real app/HTTP with public isolated stores and synthetic model transport. Pin
next-turn capture, private/selected disabling/reset, complete history/image,
unconfirmed/refused plan draft retention and Stop/late-owner behavior. Preserve
RED receipts and describe fixture failures separately. Full source/mirror suites
remain serial with reviewed source fingerprints. Synthetic dispatch tests prove
policy, not live provider reliability, model quality, speed or hybrid usefulness.

## Credential deadline verification — 2026-11-13

Run `node --test tests/credential-deadline-frontend.test.mjs tests/credential-view-frontend.test.mjs tests/frontend-failures.test.mjs`
plus existing conditional-removal/corruption HTTP, privacy and provider-pool suites.
Controlled-clock tests pin14999/15000ms over both fetch and body stalls, Add/Remove,
list expiry, signal abort, zero timer leaks, same-provider newer draft separately
from provider switching, late success/rejection, a newer mutation owner, globally
uncertain recovery and stale pre-recovery list refusal. Keep409 display-refresh
GET separate from mutation replay. The old frontend-failure fixture provides real
AbortController/timers to exercise the bounded request; its assertions are retained.

Run `CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/credential-deadline-browser.mjs /new/public/artifact/directory`
for actual app/backend/encrypted temporary store coverage through a harness-owned
loopback proxy. Hold the acknowledgement after actual mutation commit, including
real headers plus a partial body, and advance only the client clock. Verify honest
uncertainty, exact raw-draft retention, explicit one-GET recovery, committed state,
no mutation replay and no old publication/new-owner release. Release all holds and
stop only owned browser/server/proxy resources. Use public keys only. These tests
verify client liveness/recovery; they do not qualify provider latency or server
mutation quiescence. Run reviewed source/mirror full suites serially.

## Search acquisition outcome verification — 2026-11-14

Run the search-outcome unit/HTTP/frontend suites and existing source-association,
source-inspection, empty-evidence fallback, privacy/memory, cancellation and shared
budget controls. Retain actual REDs for indistinguishable observations and missing
main-answer notices. Distinguish both failed branches from at least one bounded
parse without supported rows, including mixed failures and unsupported markup.
Filtered API rows must not claim available; overflow remains413, and cancellation
cannot start fallback or become a normal outcome. Keep legacy arrays and strict
source packets unchanged. Cloud no-evidence500 must precede credentials/providers.

Run `CHLOQ_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/research/search-outcome-browser.mjs /new/public/artifact/directory`
for actual frontend/Chromium with synthetic public APIs. Check notices outside
collapsed routing details, partial/zero completed tasks, absent/unknown/wrong-task
metadata, public/private/memory scope and delayed Stop/reset. UI observations do
not enter canonical history, browser storage, source packets or notes. Review only
affected fingerprints and mirror pairs, then full source/mirror serially. These
tests establish reporting, not restored search coverage, factual accuracy or model
quality; no global proxy/environment change follows.

## Explicit project discovery verification — 2026-11-14

Run the project-catalog store/commands/HTTP/controller/panel tests plus existing
project-memory privacy, filesystem/lease/selection and source-draft controls.
Preserve actual absent-route/control REDs before implementation. Require sorted
current IDs after restart, missing-root no-write empty, enabled zero-note versus
forgotten absence,16-project whole response, and unrelated corruption/stage/foreign
lease refusal without writes or partial names. Private ALS/sticky/expired tokens
and extra request fields must refuse before the observable lazy factory.

Client tests require15-second fetch/body deadlines,1024 raw-byte bounds including
whitespace, exact sorted schema, superseded/closed/private late results and no
automatic discovery/Open/selection. Show/refresh/error must preserve every draft
field/approval/edit/source capture, Find and selected context. Same-ID is a no-op;
dirty/busy/invalid switches refuse before callbacks. Exercise manual and chooser
paths, callback reentrancy and the app's project-change source-outcome revocation.

Use actual frontend/backend/temp-store Chromium acceptance to save two fictional
projects, restart, discover without remembered names, choose then separately Open
and explicitly select. Audit requests and retained bytes; no actual user store,
credentials, model calls or external network is needed. Separate internal full
record validation from IDs-only response claims. Refresh reviewed runtime hashes,
run docs/scoped/browser checks and full source/mirror suites serially. Catalog
mechanics do not establish useful model recall or full Plan C completion.

## Cold model availability verification — 2026-11-15

Run `node --test tests/model-availability-owner-reserve.test.mjs tests/model-availability.test.mjs tests/model-selection-policy.test.mjs tests/local-runtime.test.mjs tests/capacity-boundaries.test.mjs tests/runtime-owner-guard.test.mjs tests/thermal-admission.test.mjs`
and `node test_model_registry.mjs`. Preserve the cold 4000 MiB and reserved 4263 MiB
REDs; require refusal at 4063 MiB and exact 4064/4264 MiB admission boundaries with
the shared owner allowance. Resident task plus 900 MiB reuse must charge existing reservations once without a
second cold allowance, and invalid cold estimates must remain unavailable.
Review only the affected availability fingerprint, mirror reviewed files, run
docs checks and full source/mirror suites serially. Synthetic boundary tests do
not qualify a native runtime/model, change the sole ledger or waive actual
physical-memory, thermal, ownership, privacy and runtime-hold checks.


## Text-only tool-payload completion verification — 2026-11-16

Run `node --test tests/text-completion-tools.test.mjs tests/text-completion-tools-http.test.mjs tests/runtime_completion.test.mjs tests/cloud-completion.test.mjs tests/reasoning-runtime.test.mjs`
and the existing privacy, selected-memory, fallback and native lifecycle suites.
Preserve actual HTTP REDs: unsupported tool/legacy-function responses returned
completed locally, including private work and public work with an available cloud
provider. Require local unavailability without credentials; permitted fallback
must publish only the actual cloud final/executor. Private rejection must not
enter cloud/search, publish partial content or leak tool arguments. Check ledger
release after confirmed stop independently of answer usability.

Pin malformed falsy fields, metadata local callers, empty/null controls, ordinary
literal documentation tags and capped diagnostics. Study observations must be
incomplete with empty final and `unsupported_tool_payload`. These are synthetic
transport/contract checks, not real tool use or model reasoning-quality gains.
Review only the three changed runtime fingerprints, mirror reviewed files while
preserving the historical test-inventory difference, and run docs checks plus
full source/mirror suites serially.

## Confirmed repair verification — 2026-11-22

Use `node --test tests/config-fail-closed.test.mjs tests/outbound-policy.test.mjs tests/outbound-policy-http.test.mjs tests/thermal-selection.test.mjs tests/runtime_profile.test.mjs tests/graph-executor.test.mjs` for focused repair regressions. Run existing private/selected-memory, Direct Cloud, deadlines, provider cancellation, runtime lifecycle and graph suites. Mirror reviewed code/tests/docs and update only changed source fingerprints after diff inspection. Run source and mirror full suites serially. Retain RED and GREEN outputs; no model study is needed for these software repairs.

## Private alpha candidate checks — 2026-11-22

Run `node --test tests/local-install.test.mjs tests/local-install-recovery.test.mjs tests/alpha-usability.test.mjs tests/search-outcome-http.test.mjs tests/empty-evidence-fallback.test.mjs` plus existing release and policy tests. `tests/research/direct-cloud-browser.mjs` now verifies Local only, explicit no-web cloud, permission acknowledgements, input naming and response announcements through real frontend/backend HTTP with synthetic providers. A candidate build must include the reviewed working changes via a vetted local source checkpoint; the builder intentionally reads committed HEAD. Keep external stores and native ownership separate. A software candidate retains blocked AI/platform acceptance until real quality and target evidence pass.

## Historical routing and lifecycle review — 2026-11-22

Run `node --test tests/hardware-routing-precedence.test.mjs tests/hardware-routing-http.test.mjs tests/queue-cancellation.test.mjs tests/outbound-policy-http.test.mjs tests/private-history-fidelity.test.mjs tests/shared-interaction-budget.test.mjs tests/local-runtime.test.mjs tests/launcher-ownership.test.mjs`. Preserve the hardware override, cancelled-slot and headers-already-sent RED receipts. Verify healthy local eligibility, saturated CPU rejection, Local Only refusal before credentials, continued HTTP service, active cleanup serialization and distinct async scopes. Launcher paths must decode file URLs for the mirror's spaced directory. Run canonical and mirror full suites serially; synthetic model presence and transports do not qualify native startup, cleanup recovery or port-8080 exposure. See [routing-review triage](docs/evidence/ROUTING_REVIEW_2026_11_22.md).


## Native lifecycle regression verification — 2026-11-22

Run `node --test tests/native-initialization-budget.test.mjs tests/native-startup-ownership.test.mjs tests/native-owned-transport.test.mjs tests/runtime-access.test.mjs tests/runtime-termination.test.mjs tests/local-runtime.test.mjs tests/runtime-owner-guard.test.mjs tests/model-invocation.test.mjs tests/model-assets-integration.test.mjs tests/doctor-cli.test.mjs` and existing private/selected-memory/shared-budget/browser gates. Preserve deadline, ownership, redirect and access-file REDs separately. The Linux adapter tests use only exact owned inert children, including TERM resistance and an unrelated-process control; denied identity/API and non-readable pidfd events must not certify exit. Core contracts do not expose pidfds; unsupported platform control fails closed. Native-only prerequisites are separate from the Node-only app preview.

`tests/research/native-lifecycle-diagnostic.mjs` is an explicit pinned no-model diagnostic, not an automatic test or alternate production launcher. It verifies real native auth/origin and exit through the shared adapter using an empty model directory, offline mode, bounded CPU/address-space and no generation. Its raw sanitized receipt is separate from synthetic and real-model qualification. Review all affected modules/allowlists and mirror only reviewed paths, then refresh explicit fingerprints and run source/mirror full suites serially. Preserve earlier1199/1172 checkpoint receipts. Do not turn software greens into native/laptop/Windows acceptance.

Current reconciliation: [native lifecycle evidence](docs/evidence/NATIVE_LIFECYCLE_2026_11_22.md).

## Native planning contract verification — 2026-11-23

Run `node --test tests/native-planning-schema.test.mjs tests/validator-fallback-integration.test.mjs tests/model-invocation.test.mjs tests/invocation-private-boundary.test.mjs`.
Preserve the failing-before-repair receipts and check the actual outgoing native
schema, worker-mode compatibility, immutable contracts, invalid mode refusal and
negative/low-confidence validator outcomes. Native schema support is a pinned
runtime qualification question; keep parser failure and refusal paths tested
even when the runtime is expected to honor the schema.

For real model studies, freeze tasks and scoring rules before outputs, retain
incomplete/refused answers as failures, and separate execution, format compliance
and whole-answer adequacy. Exposed development cases and fresh confirmation
cases must be reported separately. Do not strip fences to improve a score,
attribute a combined prompt/schema intervention to either component alone, or
equate HTTP success with an adequate answer. Keep diagnostic temperature/seed
overlays outside delivered source and distinguish process-cold starts from
disk-cache-cold starts. Report native RSS alongside cgroup memory charges because
shared cached model pages may be charged outside the diagnostic container.
Run full canonical and mirror suites serially after model workloads have stopped.

The real-model cloud checkpoint and Linux/Windows no-go decisions are recorded
in [cloud native alpha evidence](docs/evidence/CLOUD_NATIVE_ALPHA_2026_11_23.md).

The subsequent isolated authority/format comparison and retained negative results
are in [worker contract study](docs/evidence/WORKER_CONTRACT_STUDY_2026_11_23.md).
Its prompt-only and generic JSON-object candidates did not meet the prospective
quality threshold and were not copied into production. Future work must preserve
the distinction between diagnostic hypotheses and adopted behavior.

## Original request and final composition — 2026-11-28

Run the native planning schema, validator fallback, outbound policy HTTP,
shared interaction budget, final answer memory and hybrid context tests. Require
the exact original request once in the final model's role history, the issued
supporting results in order, and no dispatch on missing or changed inputs.
Keep no-cloud and no-web checks independent. Run source and mirror suites
serially and inspect the shared deadline behavior. Real provider smoke confirms
connectivity only. Cross-check the new composition policy on fresh matched
requests before qualifying answer quality or latency.

For the explicit search omission guard, run outbound policy HTTP, alpha
usability, hypothetical routing, Direct Cloud, selected memory and shared
interaction budget tests. Verify that denied web access refuses before planning,
that a plan omitting requested retrieval refuses before workers, and that a
normal non-search request or a plan with retrieval remains available. Verify
the draft survives refusal and an unpublished planning slot is reclaimed.

Run the outbound-policy HTTP, fallback rotation, privacy and selected-memory
tests after changing local worker failure reporting. Verify an unavailable
result with zero credential reads and zero provider calls under a cloud veto.
Exercise missing provider configuration and successful authorized fallback
as separate controls.

For the HTTP simulation boundary, run hardware routing HTTP, alpha usability,
Direct Cloud, image intake, conversation context, selected project memory,
outbound-policy and shared-budget tests. Check that mock and explicit complexity
previews issue no receipt, real planning uses host telemetry, and Chat retains
the draft when the server returns a preview. Keep fixtures for executable
requests in the test process rather than overriding live telemetry by HTTP.

For issued sole-task prompt transport, run outbound policy, Direct Cloud,
normal and hybrid history, image intake, selected memory and shared interaction
budget tests. Verify one current role message for plain issued tasks, exact
earlier repeats and intact evidence/dependency envelopes. Distinguish fixed
prompt transport from model answer quality in the real-run evidence.

For the [exact arithmetic tool](backend/exactArithmetic.js), run the structured
planner, tool registry, graph executor and outbound-policy HTTP tests.
Verify precedence, exact decimals and reduced fractions. Include refusals
for undefined calculations, incomplete expressions and upstream inputs.
Keep the dedicated tool flag and report tool correctness separately from
model answer quality.
