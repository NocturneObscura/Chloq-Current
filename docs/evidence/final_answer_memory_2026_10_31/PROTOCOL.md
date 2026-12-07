# CHLOQ-OVERNIGHT-REVIEW-20261031: minimal final-answer admission repair

User identifier date 2026-10-31; current client date 2026-10-30 America/New_York.
Baseline 3f5e46b853a6f87fc8510dbfe205041df3972490, parent freeze922a814,
prior source317dd0f. One bounded software correctness repair, no model-quality
experiment. Freeze this protocol and test bytes before any new observations or
production edits. Prior diagnostic expected-loss cases and raw evidence stay intact.

## Authority, root cause and approaches

Backend server orchestration returns task plans; execute-task returns a complete
task response with execution_status/output. The frontend at app.js1104–1136 is
currently authoritative for selecting the user-visible main answer: confirmed
completed nonempty non-marker outputs in plan order; collapse to one formatting
task only if all tasks completed and that task's valid transitive closure covers
all tasks. Neither largest ID, response arrival order, nor a backend final-answer
designation exists. Models' semantic coverage is unverified.

app.js1054–1059 separately joins Object.values outputs into memory. An early long
draft then consumes the assistant's first2000UTF16 units and excludes a short
selected final. Shared selector only removes this source mismatch; it cannot
guarantee atomic pairing/admission. Raising caps/raw archival/PlanC memory would
expand scope and actual context costs. Chosen approach: preserve existing selector
rules, admit only its canonical answer, and synchronously commit one terminal
user/assistant pair after rendering succeeds. Nonselected drafts get no history
allocation. Existing routing-details display remains, without granting drafts
final status.

## Deterministic designation, admission and eviction

- Extract the current selector unchanged into a pure selection of raw TEXT,
  selected IDs and incomplete flag. Rendering and memory consume that ONE result.
  Canonical raw model/task text is not rendered HTML or verification UI notices.
- Keep the current prompt pending in a per-send volatile object; planning gets
  the exact prior retained snapshot, without the current request. Worker payloads
  remain current-inclusive, bounded with the same normalizer and20record ceiling.
  At20complete prior records, evict the oldest whole pair to fit pending user:
 19worker records versus20planning records. This remaining difference is explicit.
- Retain existing normalization: original input shorter than2UTF16 units is not
  representable; strip <...> tags with existing regex, trim, prefix2000UTF16 units
  plus existing12unit ...[trimmed]. No char-to-token assumption. If either side is
  unrepresentable or stripped to empty, admit NEITHER; do not create an orphan.
  One-character and markup-only loss remain visible limitations, not fixes here.
- Construct both normalized records before mutation. After successful assistant
  append, in the same synchronous call stack, append user then assistant together.
  Before admission evict oldest whole user/assistant pairs until both fit within
 20records. For legacy/test-only malformed role sequences evict the oldest orphan
  record individually when no leading pair exists; do not invent/rewrite roles.
  Normal product sessions start empty and use paired commits exclusively.
- One object per send, active identity and once-only execution/finalization flags
  prevent duplicate/reentered/stale controller results from publishing or committing.
  Scope does not survive that send or privacy reset; no content-based deduplication.
  Legitimate identical sends remain distinct. No new persistent store or DOM attrs.

## Terminal policies and honest lifecycle limits

Success: canonical completed answer becomes exactly one bounded assistant record.
Long canonical: admitted prefix+existing trim marker; suffix loss remains.
Partial: keep the existing visible incomplete warning and selected successful
outputs. Prefix its SAME plain warning to memory so partial text is not remembered
as an unqualified full success; UI verification notice is not model answer text.
No confirmed selected outputs/all-failed/empty/noncompleted refusal/cancel/timeout:
retain existing incomplete/error UI, commit neither user nor assistant. This is an
intentional atomic-pair policy change from the prior orphan-user behavior.
Textual refusal in a trusted completed output remains ordinary completed text;
there is no new refusal classifier. Existing failure-prefix exclusions stay.
Orchestration failure/render failure: no pair. A render failure retains prior
memory and follows existing UI error handling. No silent history-only answer.
Late fallback: accept only completed responses while the originating run remains
active; explicit noncompleted or invalidated late results never become final.
There is no frontend cancel/regenerate UI, client deadline or response expiry
timestamp in the existing API. Test invalidation is controller-lifetime testing,
NOT a new user cancel feature or proof of native cancellation. Server remains
the sole deadline authority. A completed response alone cannot prove clock fit
after delivery; no new browser clock/duration detector is invented. New sends
(including a user repeating/regenerating by resubmitting) create distinct pairs;
no in-place regenerate replacement semantics are introduced.

## Frozen tests, controls and stopping conditions

tests/final-answer-memory.test.mjs executes actual send/controller/compiler JS
with only DOM plumbing and API transport doubles. It must be run on unchanged
baseline first. RED-01 uses a >3000unit task1 draft and short covering task2 final;
main selects CANONICAL_FINAL, but baseline retained memory excludes it. The test
must fail by actual history assertion, not missing helpers/imports/syntax.
Matched no-draft/short-draft positives, long final, exact2000/2001 boundary,
Unicode/surrogate split, literal script/event markup, whitespace/one-unit/markup
only, independent plan order, noncovering compiler, two noncovering candidates,
partial/allfailed/failed dependency/status cancellation/timeout/refusal/empty,
repeated sends, eleven pairs, pending user, duplicate execution/finalization,
late invalidated result, rendering failure and concurrent reversed-arrival drafts
are fixed before production changes. Literal expected results are independent of
the new selector/normalizer. A failure-prefix genuine text remains excluded under
existing policy, explicitly not repaired. Existing selection regressions cover
additional graph validity cases; no broad graph redesign.

tests/research/final-memory-browser.py uses installed Chromium with sandbox
ENABLED, actual textarea/send events, actual main DOM, and subsequent planning
payloads. All APIs are synthetic; unknown/external requests are blocked. It checks
the primary red, matched positives, long/exact-boundary/markup/partial/cancel/empty,
eleven repeated sends and private sink/reset behavior. No sandbox bypass/install.
Private synthetic body/answer is generated/used in RAM only and never emitted in
raw observations, assertion diffs or error messages. Return only sink counts or
booleans; no browser profile/screenshot/trace recording. Rendered private answer
text is existing ephemeral UI, not a new attribute/storage/console trace.

Freeze tests unchanged across baseline/candidate/revert runs. Preserve every failed
run and classify harness mistakes separately; do not change expectations after
seeing outcomes. If an important uncovered defect requires a new test, label it
supplementary, retain the original freeze and obtain its own RED before GREEN.
After patch, rerun frozen tests, real browser, full source/mirror npm test plus
docs:check/diff review. Revert-check must use an isolated source copy with baseline
production app.js and IDENTICAL frozen tests; RED-01 must fail again. Never reset
or destructively revert the active checkout or old checkpoints.

Retain only if primary defect is gone; controls, pairs, bounds, main selection,
inert markup, duplicate/stale guards and private checks hold; source/mirror full
regressions pass; production diff is narrowly reviewed. A separate critic reviews
the diff and evidence. Their read-only review is independent; author-written tests
are not independent measurements of model quality. Stop if a minimal safe repair
requires larger lifecycle/provider/context architecture or safety relaxation.

## Noninterference, residual losses and model readiness

No backend/provider/native/gateway/ledger/deadline/memory/thermal/privacy-policy
changes. Preserve shared180000ms ceiling,900MiB reserve,85C guard, cancellation,
quarantine, ownership and original sources/checkpoints. No new web calls, models,
runtimes, training, paid inference, PlanC/vault/session store/summarizer, website,
push/merge/deploy. Existing single-user busy serialization stays.

Residual:2000unit prefix,20record selection, regex markup stripping, one-unit
omission, surrogate splitting, aggregate16384UTF8byte backend refusal, planner/
worker snapshot difference, worker/dependency clipping, local synthesis omission,
duplicate Gemini history, provider fallback representation differences and semantic
omission by a compiler. This repair must not be reported as semantic reasoning.

Next laptop gate: licensed pinned GGUF and executable hashes, actual supported
Windows11/8GB or reviewed WSLhost+guest ownership/safety path; reliable physical
memory/thermal checks; same runtime apply-template/tokenize/props counts including
wrappers+output versus actual n_ctx. Current4096registry configuration is not
verified token capacity. Only then freeze identical-history direct-model/CHLOQ
tasks and measure real correctness, prefill/decode, end-to-end latency, native peak
RAM plus system low, paging and supported CPU thermals. No cloud proxy acceptance.

## Execution plan and preservation

1. Validate clean3f5e46b, all previous raw-manifest/freeze hashes, original source
   and recovery branch. Repeat485/451baseline suites, record skips/failures.
2. Freeze this specification, fixture/harness/browser bytes; commit before RED.
3. Observe baseline red and positive controls; preserve observations/logs.
4. Implement shared designation and atomic bounded priority admission, mirror only
   reviewed files, update precise docs and app.js fingerprint only.
5. Observe candidate and isolated revert RED, real browser, full serial regressions;
   independent final review, hash preservation and checkpoint. Stop.

Review focus: incomplete qualification; malformed/one-unit pairing; eviction;
post-render failure; duplicate/reentered/late controller; mainDOM vs raw source;
privacy sinks; no expansion into server or semantic memory. User supplied explicit
execution authorization; no additional design/plan approval loop is required.
