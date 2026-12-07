# Phase1 shared-interaction-budget experiment — 2026-10-29

## Decision and provenance

Accept this bounded software-policy increment, with the documented limits and
no unresolved Important reviewer findings after the RED/GREEN fix pass. Stop
here. This is not reasoning quality, compute efficiency, production release
or8GB laptop acceptance. Original commercial SIMPLIFY verdict unchanged.

Canonical source /workspace/chloq-phase1-sandbox on
phase1-shared-interaction-budget. Candidate baseline828e21c8f7a0d753273ea081d7545f3dbd102f9e
was clean and its53 prior reviewed hashes/receipts were checked. Fresh unchanged
source440/440 and mirror406/406 independently passed, rather than trusting old
reports. Original dirty /workspace/chloq-phase1 at4c42fe5 and926 inventoried files,
v3.0.1 and prior checkpoints were preserved. Mirror only receives reviewed files;
its inherited test inventory still differs.

Two independent protocol reviewers challenged mechanism/limits/cancellation/
privacy and cross-challenged the alternatives. Root chose the simplest in-memory
registry retaining the ORIGINAL ingress clock, no second resource ledger. Freeze
checkpoint569353c preceded product edits and observations; its design/plan/fixture
hashes are in shared_budget_2026_10_28/FREEZE.json. The existing preregistration
remains unchanged as a historical document. Final code/evidence reviewers found
Important gaps; findings and root closure are separate files in that directory.

## Implemented behavior

A random handle+scope bearer pair binds the original suspend-inclusive elapsed
budget, resolved privacy class, exact private-token identity and actual planned
numeric task IDs. TTL is the original configured budget, at most180000ms; no
client remainingMs/deadline/retry/API key can renew it. Restart discards handles.
All planning/validation, dependent HTTP tasks, search, queueing, tools, cloud and
fallback work use the same remaining budget. Dispatch checks also run after
synchronous preparation. Gateway/native runtime remain resource authority;900MiB
physical floor,85°C ceiling, ledger/ownership/quarantine policy remain intact.

Registry64records/32IDs/8attached per interaction/128global; no live/terminal
eviction before original expiry. One attempt per issued ID, duplicate409;
distinct issued tasks including identical text still execute. No output cache
or same-ID retry. Existing execute-task without interaction stays standalone.
Invalid supplied metadata never falls back to standalone. Copied complete pairs
transfer bearer authority; intentional fresh requests are new work, not a quota
bypass this protocol claims to prevent.

Explicit cancel/admitted disconnect cancels siblings and future waves. Normal
response finish detaches only. HTTP timeout/cancel does not release native holds
or confirm native/remote termination. Private bookkeeping persists no prompts,
outputs, content hashes, bearer values or credentials.

## Frozen identical-script comparison

Actual HTTP with synthetic model/provider/native identity/hardware. Baseline is
archived828e21c source, not a reimplementation. Unchanged frozen scripts ran3
repetitions per arm, baseline block then candidate block. Both exclude the
browser's200ms delay and shorten hardware sampling identically.600ms experiment;
production maximum remains180000ms.

Response time measured from observed orchestration admission to last related
HTTP response (queue target measured separately from unrelated hold), milliseconds:

| Arm | Reset-per-request median [range] | Shared median [range] | Completed / status | Observer-late dispatches old→new |
|---|---:|---:|---|---:|
|100+100+100 positive|355.82 [345.96–362.00]|354.37 [346.80–372.82]|all3 stages complete,3/3 in both|0→0|
|200+200+200 boundary|655.11 [648.36–662.29]|604.41 [604.11–605.15]|old final200; shared final504,3/3|0→0|
|extra200 fallback|858.04 [857.83–858.45]|604.10 [603.94–605.20]|old fallback completes; shared final504,3/3|3→0|
|450ms unrelated queue hold|806.34 [804.89–822.94]|604.72 [604.39–604.94]|old target200; shared target504; unrelated hold200,3/3|3→0|

The boundary is not a failed positive:200+200+200 plus overhead is not guaranteed
under600. Fewer completed calls or shorter rejection time is not an efficiency
win. Frozen primary late counter uses a2ms alignment assumption that is NOT an
empirically measured error bound. It alone does not establish strict no-late-work
acceptance. Separate injected-clock tests exercise synchronous expiry, suspend,
clock failure and preparation/queue/search/cloud/tool boundaries without tolerance.
The matrix accepted flag only checks its late counter and positive completion;
whole-increment acceptance additionally requires the controls and regressions.

Candidate last synthetic activity: boundary603.51–604.28ms,
fallback603.54–604.48ms, queue697.64–700.69ms including the unrelated hold.
There is no600ms universal quiescence guarantee. Raw response/abort/quiescence/
fixture-exit/ledger timestamps are retained in comparison.json and matrix files.
At queue timeout the unrelated native hold remains600MiB. Dedicated synthetic
lifecycle controls separately retain600MiB at timeout for dispatched work: owned
confirmed fixture exit precedes release; unowned-unconfirmed retains600MiB and
quarantines subsequent generation. No actual native model or laptop sensor was
used. Remote provider quiescence remains unknown.

## Failures, controls and limitations

Preserved RED logs: invalid supplied authority originally executed200; typed-array
scope caused500; shared expiry during context probe still allowed tokenize/props;
native health/startup/identity preparation crossed expiry before dispatch; graph
admission crossed expiry before tool execution; duplicate graph returned500
instead of409. Each relevant regression passed after its code fix. The first
review-fixes run was21/22 because graph status had not yet been corrected; that
failure remains preserved. Added global-cap/terminal/invalid-publication/private-
expiry coverage; controls cover distinct-task positives, replay, scope/private
confusion, isolation, cancellation, restart and standalone operation.

This bounded test set cannot quantify semantic false-refusal rate, optimal caps,
real inference correctness, remote termination, exact physical peak RAM, thermal
behavior, energy or target laptop performance. Ledger is still in-process;
existing PID race/periodic safety observation limits remain. No model download,
Laya training, paid inference, push or merge. No conversation-aware planning
implementation. Native cleanup can extend beyond response budget safely.

## Final verification and preservation

| Check | Actual result |
|---|---|
|Fresh unchanged828e21c source / mirror|440 /406 passed, zero failures|
|Final complete source npm test|465 passed,0 failed,0 cancelled;51.172s outer wall|
|Final complete mirror npm test|431 passed,0 failed,0 cancelled;50.687s outer wall|
|Final review-fix scoped run|24 passed,0 failed; subsequent HTTP privacy-expiry run9/9|
|Final primary candidate matrix|12 recorded rows, positives3/3 complete, observed late counter0|
|Documentation/source fingerprints + diff whitespace|passed source and mirror|
|Freeze hashes|all5 unchanged|
|Archived baseline source vs git828e21c|130 files byte-identical, fixtures checked separately|
|Original dirty checkout preservation|926 source files match receipt; HEAD/dirty status unchanged|

The25 new test cases explain465−440 and431−406; inherited inventories differ.
Both complete suites include documentation checks. Outer suite wall times and
200ms sampled process-group RSS in runner receipts are software verification
metadata, not product latency or native peak physical memory. Expected corrupt-
keystore fixture warnings and failure-path logs are synthetic. Tests did not
read live credentials or use paid inference. Earlier failed tests remain negative
evidence, not part of a silently rewritten passing history.

Important findings were reproduced and resolved; no second independent review
of the fix pass is claimed. Remaining evidence-review minors are disclosed: the
assumed observer alignment and narrow primary accepted flag. Semantic refusal
rates, cap calibration, remote quiescence and target-native behavior remain open.

## Reproduction and raw evidence

External directory: /workspace/transfers/phase1-shared-budget-20261028-ahh8_nwk/.
INTAKE.json, baseline-source/baseline-mirror result/stdout/stderr receipts,
FREEZE_CHECKPOINT.txt, matrix-baseline.json, matrix-candidate-reviewed.json,
comparison.json, compare.py and every intermediate/RED log remain preserved.
The final checkpoint and all changed paths/hashes are in the external final
receipt and CHANGED_FILES.txt, avoiding self-referential commit hashes.

```bash
node tests/fixtures/shared-budget-experiment.mjs /workspace/transfers/phase1-shared-budget-20261028-ahh8_nwk/baseline-828e21c baseline /new/path/baseline.json
node tests/fixtures/shared-budget-experiment.mjs /workspace/chloq-phase1-sandbox candidate /new/path/candidate.json
node --test tests/shared-interaction-budget.test.mjs tests/shared-budget-http.test.mjs tests/shared-budget-preparation.test.mjs tests/shared-budget-native-lifecycle.test.mjs
npm test
npm --prefix 'CHLOQ 3.0/chloq' test
```

Use new result paths; frozen scripts themselves overwrite the explicit output
while accumulating rows. Do not overwrite preserved observations. The external
compare.py derives the recorded aggregate without changing acceptance rules.

## Next experiment recommendation

Review this increment before beginning bounded raw-conversation-context fidelity.
Then compare intact/decomposed/decomposed+critic/cheap omission-veto controls with
identical context and equal total budgets; preserve the30developmental×3seed
backlog and frozen fresh50case gate before promotion. Exact-origin timing
instrumentation should precede any hard response-latency or efficiency claim.
Stop here; this report is not authorization to implement those next experiments.

## Exact changed paths versus828e21c

- `.superpowers/sdd/2026-10-28-shared-interaction-budget/progress.md`
- `ARCHITECTURE.md`
- `CHLOQ 3.0/chloq/ARCHITECTURE.md`
- `CHLOQ 3.0/chloq/SECURITY.md`
- `CHLOQ 3.0/chloq/WORKFLOW.md`
- `CHLOQ 3.0/chloq/backend/contextProbe.js`
- `CHLOQ 3.0/chloq/backend/exactTools.js`
- `CHLOQ 3.0/chloq/backend/executionOrchestrator.js`
- `CHLOQ 3.0/chloq/backend/geminiProvider.js`
- `CHLOQ 3.0/chloq/backend/graphExecutor.js`
- `CHLOQ 3.0/chloq/backend/interactionBudget.js`
- `CHLOQ 3.0/chloq/backend/localRuntime.js`
- `CHLOQ 3.0/chloq/backend/modelInvocation.js`
- `CHLOQ 3.0/chloq/backend/nvidiaProvider.js`
- `CHLOQ 3.0/chloq/backend/requestCancellation.js`
- `CHLOQ 3.0/chloq/backend/server.js`
- `CHLOQ 3.0/chloq/backend/webSearch.js`
- `CHLOQ 3.0/chloq/docs/PHASE1_RESEARCH_BACKLOG.md`
- `CHLOQ 3.0/chloq/docs/documentation-baseline.json`
- `CHLOQ 3.0/chloq/docs/evidence/PHASE1_SHARED_INTERACTION_BUDGET_2026_10_29.md`
- `CHLOQ 3.0/chloq/docs/evidence/shared_budget_2026_10_28/ACCEPTANCE_CLOSURE.md`
- `CHLOQ 3.0/chloq/docs/evidence/shared_budget_2026_10_28/FINAL_REVIEW_FINDINGS.md`
- `CHLOQ 3.0/chloq/docs/evidence/shared_budget_2026_10_28/FREEZE.json`
- `CHLOQ 3.0/chloq/docs/evidence/shared_budget_2026_10_28/PROTOCOL_REVIEW.md`
- `CHLOQ 3.0/chloq/docs/evidence/shared_budget_2026_10_28/comparison.json`
- `CHLOQ 3.0/chloq/docs/superpowers/plans/2026-10-28-shared-interaction-budget.md`
- `CHLOQ 3.0/chloq/docs/superpowers/specs/2026-10-28-shared-interaction-budget-design.md`
- `CHLOQ 3.0/chloq/frontend/app.js`
- `CHLOQ 3.0/chloq/tests/fixtures/shared-budget-clock-controls.mjs`
- `CHLOQ 3.0/chloq/tests/fixtures/shared-budget-experiment.mjs`
- `CHLOQ 3.0/chloq/tests/fixtures/shared-budget-mocks.mjs`
- `CHLOQ 3.0/chloq/tests/shared-budget-http.test.mjs`
- `CHLOQ 3.0/chloq/tests/shared-budget-native-lifecycle.test.mjs`
- `CHLOQ 3.0/chloq/tests/shared-budget-preparation.test.mjs`
- `CHLOQ 3.0/chloq/tests/shared-interaction-budget.test.mjs`
- `SECURITY.md`
- `WORKFLOW.md`
- `backend/contextProbe.js`
- `backend/exactTools.js`
- `backend/executionOrchestrator.js`
- `backend/geminiProvider.js`
- `backend/graphExecutor.js`
- `backend/interactionBudget.js`
- `backend/localRuntime.js`
- `backend/modelInvocation.js`
- `backend/nvidiaProvider.js`
- `backend/requestCancellation.js`
- `backend/server.js`
- `backend/webSearch.js`
- `docs/PHASE1_RESEARCH_BACKLOG.md`
- `docs/documentation-baseline.json`
- `docs/evidence/PHASE1_SHARED_INTERACTION_BUDGET_2026_10_29.md`
- `docs/evidence/shared_budget_2026_10_28/ACCEPTANCE_CLOSURE.md`
- `docs/evidence/shared_budget_2026_10_28/FINAL_REVIEW_FINDINGS.md`
- `docs/evidence/shared_budget_2026_10_28/FREEZE.json`
- `docs/evidence/shared_budget_2026_10_28/PROTOCOL_REVIEW.md`
- `docs/evidence/shared_budget_2026_10_28/comparison.json`
- `docs/superpowers/plans/2026-10-28-shared-interaction-budget.md`
- `docs/superpowers/specs/2026-10-28-shared-interaction-budget-design.md`
- `frontend/app.js`
- `tests/fixtures/shared-budget-clock-controls.mjs`
- `tests/fixtures/shared-budget-experiment.mjs`
- `tests/fixtures/shared-budget-mocks.mjs`
- `tests/shared-budget-http.test.mjs`
- `tests/shared-budget-native-lifecycle.test.mjs`
- `tests/shared-budget-preparation.test.mjs`
- `tests/shared-interaction-budget.test.mjs`
