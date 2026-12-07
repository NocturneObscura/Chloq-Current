# Phase1 conversation-context fidelity — 2026-10-29

## Outcome and scope

Retain one received-snapshot transport improvement, supported by the frozen
comparison and final regressions. This is not semantic or full conversation
fidelity. The separately frozen model-quality design remains BLOCKED. No
reasoning/model-quality/8GB laptop or commercial-verdict upgrade. The preceding
shared-budget software-policy increment is provisionally complete with its
unverified observer alignment, simulated native quiescence, uncalibrated session
caps and absent laptop performance data unchanged.

Baseline3e168735ccd27d214d3fc60a748c9d5a863b293c, canonical
/workspace/chloq-phase1-sandbox on phase1-context-fidelity. Verified clean intake,
67prior reviewed hashes, five shared-protocol hashes, prior checkpoints/v3.0.1
and926original source files plus dirtyHEAD. Fresh baseline source465/mirror431
passed independently. Original source/checkpoints/negative evidence preserved.
Protocol/design/cases/mocks/harness frozen3947e86 BEFORE product changes or
primary observations; all8hashes remain in context_fidelity_2026_10_29/FREEZE.json.
Two independent adversarial reviewers crosschallenged mechanism and fairness;
original reports and root prefreeze closure remain separate. A fresh final
reviewer found one Important defect; original review and fix closure are separate.

## Where context is lost

Baseline line references; independent detailed audit in PROTOCOL_REVIEW_A.md:

| Path | Observed loss/limitation | This increment |
|---|---|---|
|Browser app.js:62-72|strips markup, first2000chars per message,last20records|Still open; no full original-history claim|
|Browser app.js:575,589|current appended before planning payload; duplicated current|Capture prior planning snapshot before append; genuine repeated earlier turns retained|
|server.js:261-275|omits supplied history from orchestrator|Fixed validated handoff|
|executionOrchestrator.js:77,93; taskDecomposer.js:392; decompositionValidator.js:47|only current prompt reaches planner and validator|Same received raw history now in both native message arrays|
|decompositionValidator.js:22-32|rubric concerns structure/redundancy, not proven omission coverage|Unchanged; transport is not semantic verification|
|server.js:439-483,570-578|1500/3000history chars; oversized recent turn can hide older context; local compile drops history|Still open|
|server.js:458-466,727,738|dependency outputs prefix-cut3500/8000/1500chars|Still open|
|server.js:643-651,783-806|provider fallback changes history/context supplied|Still open|
|privateExecution.js:61-66|private downstream20turn/2000char/6000dependency limits|Still open; private planning still bypasses ordinary models|
|frontend app.js:1055-1058 vs1130-1133|stores concatenated drafts, not selected final answer|Still open|
|executionOrchestrator.js:310-320|intact fallback means current prompt, not reconstructed full conversation|Still open; NOT_REACHED never counts as delivery|

## Smallest retained mechanism

backend/conversationContext.js validates a copied user/assistant role/content
snapshot:20records,16384aggregate UTF8content bytes; invalid400/oversize413.
Whole snapshot accepted or refused; no slicing/normalization/HTML stripping/
selection/summary/deduplication. Empty strings remain data. Current prompt stays
separate, under existing body/native context limits. Native context probing may
still refuse a valid ingress snapshot. Direct helpers validate before catches,
metrics/simulation/structural return and reject private scope/markers. Sparse
arrays now refuse schema400 instead of skipping missing entries.

History-bearing requests disable current-only greeting/power/structured shortcuts
and refuse effective configured simulation; empty-history positives still work.
Server private branch remains early/local-only. Existing grammar-valid historical
private markers are tested with privateMode:false, without changing marker rules.
No new store, content hash, persistence, shared metadata, clock, model purpose or
resource ledger. Invocation gateway, shared180000ms ceiling,900MiB/85C, privacy,
cancellation, native reservations/owned cleanup/quarantine remain authoritative.

## Frozen studies and honest provenance

The historical30×3 was a backlog target, not an available fixed30-case artifact.
Only six pilot cases were found. New public30developmental fixtures materialize
that target with explicit provenance, six categories×fivecases and newly chosen
17/29/43seeds. Old pilots/public exploratory50 remain unchanged. Fresh50is not
created/opened and must be independently authored/contamination-screened later.

Four-arm MODEL design: Aintact; Bdecomposition including existing validator;
CBplus one bounded critic; DBplus deterministic raw-envelope/dependency-structure
veto with intact fallback inside remaining budget. Same raw relevant inputs,
model/settings, wall/compute ceilings, rubric and fixed cells are specified in
frozen design. Private cases are inapplicable safety controls in all four arms,
not private decomposition successes. Equal ceilings are not equal realized FLOPs.

This model comparison is BLOCKED: configured native executable and registered
GGUFs absent; no qualified sensors or executable token/counter/sampler runner.
MODEL_READINESS.json records bounded cloud observations, not laptop access.
Before any model observation a separate reviewed immutable executable/prompts/
model-template-hashes/accounting supplement is required. No research critic,
four-arm model runner, method selection, training or model download this turn.
Cohen kappa/intent/dependency/completion/unsupported-answer/refusal quality metrics
remain NOTMEASURED, not inferred from synthetic responses.

## Immediate reproducible software-contract comparison

Actual archived3e16873 source versus repair, identical frozen30raw HTTP cases×3
labeled replays. These seed labels are repetitions, not independent model samples.
Synthetic fixed plans/validator pass results allow exact INPUT comparison only;
no mocked output is counted as successful reasoning or native inference.

| Control | Baseline | Repair |
|---|---:|---:|
|Nonempty public history matches BOTH planner+validator|0/72|72/72|
|Empty-history successful planning inputs|3/3|3/3|
|Private metadata +zero ordinary planning transports|15/15|15/15|
|Planner calls /validator calls|75/75|75/75|

These are24nonempty public cases,1empty positive and5private cases, each repeated
three times. Primary private observation is narrow; broader privacy regressions
run separately. No semantic metric is available. Raw request bytes289–2894,
history bytes0–2597 in primary fixtures. Separate boundary tests exercise full
16384byte/20record acceptance and over-limit refusal, Unicode, literal markup,
old suffix constraints and repeated turns. No-history shortcut positive survives.
Native context negative deliberately reaches zero model transports and reports
unverified intact fallback; planner/validator are NOT_REACHED, not matched.

Observed public HTTP median [range] was1416.86[1411.10–1494.71]ms baseline
and1415.97[1412.72–1488.83]ms final repair. Private controls were355.54
[353.56–357.80]ms and355.53[353.62–361.72]ms. These are descriptive fixture
observations, with no inference-speed/efficiency significance claim.

HTTP elapsed/call/request-byte observations and every case/replay are retained
in comparison.json and raw matrix files. They include explicitly synthetic
transport/hardware sampling waits; they are not model planning speed or native
resource measurements. Native peak RAM, physical-memory low, actual model tokens,
CPU/energy/thermals and target laptop behavior are not measured by this matrix.

## Failures and independent review

Initial context RED11tests:2passed/9failed, including real HTTP missing-history,
malformed admission, shortcut/simulation and browser snapshot failures plus the
missing new module. The missing module alone is not the proof. Frozen candidate
RED fails the first nonempty public input against unrepaired code. A partial
edit script stopped before frontend write, leaving that regression failed; the
completed edit passed11/11. Private simulation ordering had its own RED/GREEN.
Native context negative added afterward; scoped38/38passed.

Fresh final reviewer found sparse direct-call arrays skipped by map. This is
not a remote JSON bypass, but violates the exact direct-entry schema promise.
Eight regressions RED, then indexed own-slot validation GREEN. First sparse
log's labelcritic meant validator, corrected-label RED retained too; no critic
was executed. Scoped46/46passed after the fix. No second reviewer approval of
fixes is claimed. Optional additional split-record aggregate-byte regression is
a deferred minor; current code sums aggregate bytes and tested single-record
exact/multibyte/overflow limits correctly. Original review never rewritten.

## Final verification and preservation

| Check | Actual result |
|---|---|
|Fresh unchanged baseline source/mirror|465/431 passed,0failed|
|Final full source npm test|485passed,0failed,0cancelled;55.438s outer wall|
|Final full mirror npm test|451passed,0failed,0cancelled;54.597s outer wall|
|Final scoped policy/privacy/gateway/shared-budget set|46passed,0failed|
|Unchanged primary final-repeat cases/replays|90/90transport controls match; no quality score|
|Docs/fingerprints and diff whitespace|passed source and mirror|
|Frozen artifact preservation|new8+prior5 hashes unchanged|
|Archived baseline versus Git source|133files identical; primary fixtures separately identical|
|Original source preservation|926files,HEAD/dirty status unchanged|
|Protected gateway/native/ledger/privacy/runtime source|11source files byte-unchanged|

The20new tests explain485−465 and451−431; inherited mirror inventory differs.
Complete suites include documentation enforcement. Runner200ms sampled summed
process-group RSS was472383488bytes source/473227264bytes mirror, with minimum
conservative cloud headroom33861689344/33860231168bytes. These samples can miss
peaks/double-count shared pages and are not native peakRAM or laptop evidence.
No actual CPU consumption/model tokens/native sensor result is inferred.
Expected corrupt-keystore fixture warnings use synthetic temporary stores.

All Important findings were fixed through RED/GREEN before retention. No second
independent review of fixes is claimed. The optional split-record byte regression
remains a disclosed deferred minor. All earlier failures and intermediate matrices
remain preserved; no post-observation edits to primary scripts/cases or criteria.

## Reproduction and evidence

External evidence: /workspace/transfers/phase1-context-fidelity-20261029-q4li7jpe/.
INTAKE.json, baseline-source/baseline-mirror raw/result logs, FREEZE_CHECKPOINT.txt,
MODEL_READINESS.json, matrix-baseline.json, matrix-red.json/log,
matrix-candidate.json and final reviewed repeat, context-red/partial/green logs,
private-simulation-red/green, review-sparse-red/corrected-label-red and
review-fixes-green remain. Final source/mirror result receipts, preservation,
exact changed paths/hashes and checkpoint are stored alongside them.

```bash
node tests/fixtures/context-fidelity-experiment.mjs /workspace/transfers/phase1-context-fidelity-20261029-q4li7jpe/baseline-3e16873 baseline /new/path/baseline.json
node tests/fixtures/context-fidelity-experiment.mjs /workspace/chloq-phase1-sandbox candidate /new/path/candidate.json
node --test tests/conversation-context.test.mjs tests/conversation-context-http.test.mjs tests/context-fidelity-frontend.test.mjs
npm test
npm --prefix 'CHLOQ 3.0/chloq' test
```

Primary script requires NEW output paths; preserve old observations. Synthetic
fixture forbids unplanned model calls/real subprocess launcher/native signaling.
No paid cloud calls; live credentials excluded from verification workloads.

## Next decision

Final suites and preservation checks pass: retain only the demonstrated
received-snapshot transport repair. No semantic promotion. Next investigate explicit
browser raw-history completeness and worker/synthesis context admission as a
separate factor, or prepare the blocked pinned executable four-arm supplement
when legitimate model/runtime/sensor/counter prerequisites exist. Do not silently
truncate to make new history fit. Review this increment first; STOP here. No push
or merge, Laya training, website work, model download or paid inference.

## Exact changed paths versus3e16873

- `.superpowers/sdd/2026-10-29-conversation-context-fidelity/progress.md`
- `ARCHITECTURE.md`
- `CHLOQ 3.0/chloq/ARCHITECTURE.md`
- `CHLOQ 3.0/chloq/SECURITY.md`
- `CHLOQ 3.0/chloq/WORKFLOW.md`
- `CHLOQ 3.0/chloq/backend/conversationContext.js`
- `CHLOQ 3.0/chloq/backend/decompositionValidator.js`
- `CHLOQ 3.0/chloq/backend/executionOrchestrator.js`
- `CHLOQ 3.0/chloq/backend/server.js`
- `CHLOQ 3.0/chloq/backend/taskDecomposer.js`
- `CHLOQ 3.0/chloq/docs/PHASE1_RESEARCH_BACKLOG.md`
- `CHLOQ 3.0/chloq/docs/documentation-baseline.json`
- `CHLOQ 3.0/chloq/docs/evidence/PHASE1_CONTEXT_FIDELITY_2026_10_29.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/ACCEPTANCE_CLOSURE.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/FINAL_REVIEW.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/FREEZE.json`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/PREFREEZE_CLOSURE.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/PROTOCOL_REVIEW_A.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/PROTOCOL_REVIEW_B.md`
- `CHLOQ 3.0/chloq/docs/evidence/context_fidelity_2026_10_29/comparison.json`
- `CHLOQ 3.0/chloq/docs/superpowers/plans/2026-10-29-conversation-context-fidelity.md`
- `CHLOQ 3.0/chloq/docs/superpowers/specs/2026-10-29-conversation-context-fidelity-design.md`
- `CHLOQ 3.0/chloq/frontend/app.js`
- `CHLOQ 3.0/chloq/tests/context-fidelity-frontend.test.mjs`
- `CHLOQ 3.0/chloq/tests/conversation-context-http.test.mjs`
- `CHLOQ 3.0/chloq/tests/conversation-context.test.mjs`
- `CHLOQ 3.0/chloq/tests/fixtures/context-fidelity-cases.json`
- `CHLOQ 3.0/chloq/tests/fixtures/context-fidelity-experiment.mjs`
- `CHLOQ 3.0/chloq/tests/fixtures/context-fidelity-mocks.mjs`
- `CHLOQ 3.0/chloq/tests/fixtures/context-fidelity-overflow.mjs`
- `SECURITY.md`
- `WORKFLOW.md`
- `backend/conversationContext.js`
- `backend/decompositionValidator.js`
- `backend/executionOrchestrator.js`
- `backend/server.js`
- `backend/taskDecomposer.js`
- `docs/PHASE1_RESEARCH_BACKLOG.md`
- `docs/documentation-baseline.json`
- `docs/evidence/PHASE1_CONTEXT_FIDELITY_2026_10_29.md`
- `docs/evidence/context_fidelity_2026_10_29/ACCEPTANCE_CLOSURE.md`
- `docs/evidence/context_fidelity_2026_10_29/FINAL_REVIEW.md`
- `docs/evidence/context_fidelity_2026_10_29/FREEZE.json`
- `docs/evidence/context_fidelity_2026_10_29/PREFREEZE_CLOSURE.md`
- `docs/evidence/context_fidelity_2026_10_29/PROTOCOL_REVIEW_A.md`
- `docs/evidence/context_fidelity_2026_10_29/PROTOCOL_REVIEW_B.md`
- `docs/evidence/context_fidelity_2026_10_29/comparison.json`
- `docs/superpowers/plans/2026-10-29-conversation-context-fidelity.md`
- `docs/superpowers/specs/2026-10-29-conversation-context-fidelity-design.md`
- `frontend/app.js`
- `tests/context-fidelity-frontend.test.mjs`
- `tests/conversation-context-http.test.mjs`
- `tests/conversation-context.test.mjs`
- `tests/fixtures/context-fidelity-cases.json`
- `tests/fixtures/context-fidelity-experiment.mjs`
- `tests/fixtures/context-fidelity-mocks.mjs`
- `tests/fixtures/context-fidelity-overflow.mjs`
