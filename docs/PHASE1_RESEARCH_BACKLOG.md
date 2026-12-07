# Phase 1: research-led laptop core

Reviewed 2026-10-04. This is a proposed experiment backlog, not a declaration
that its techniques work. The user owns the product website; this work owns
CHLOQ's reasoning, hybrid orchestration and laptop infrastructure.

## Evidence boundary

- Granite's developmental 50-case study: 15 adequate, 6 partial, 29 failed;
  47 completed, 3 capped. Roughly 30-36 logged decode tokens/s is speed evidence,
  not high-quality reasoning acceptance.
- Historical Qwen 1.7B: 27 adequate, 5 partial, 18 failed. Reviews were unblinded
  and runtime conditions differed; this is not a controlled model ranking.
- Compact Qwen planner: 2 adequate, 2 partial, 2 failed despite all six finishing
  in the no-repack/1.5GiB arm. The repacked/1GiB timeout changed two factors and
  cannot isolate the cause. Full production-contract SmolLM3 comparison is open.
- Laya's reviewed synthetic model stays shadow-only. Repeated rows across only
  three held-out benchmark tasks do not establish generalization. Its metadata
  safety regressions were fixed separately from learned-model validation.
- Eight deterministic live checks and passing software suites establish narrow
  execution contracts, not intrinsic reasoning. Fast 9B acceptance is unpassed.

## Consultation and independent corrections

Claude was consulted in the existing authorized chat on 2026-10-04 and challenged
with current project-only findings. It proposed eight increments, then accepted
these corrections: overlap of marginal confidence intervals is not a test of a
paired difference; correlated Laya rows invalidate its independent-row
three-sigma inference; low AUC alone does not prove inverted labels; prompt-span
checks do not prove semantics; implicit live-information needs must be allowed;
masking previously seen outputs does not create independent blinding.

Read-only Laya source audit: trainer.py maps meets_quality=true to label 1;
baseline_models.py returns probability column 1; evaluator.py computes ROC-AUC
against that target. No inversion is demonstrated by this inspection. Actual
fitted class order and calibration direction were subsequently checked in
docs/evidence/laya-label-audit-2026-10-04.json: labels/classes are consistent,
but a negative calibration slope reverses raw AUC0.804 to calibrated AUC0.196.
This is not permission to flip probabilities or train the lab. Independent data
provenance and grouped generalization remain unresolved.
Do not flip probabilities just to improve a reported metric. Do not edit or
train agy's lab or duplicate its existing job.

## Shared experiment contract

Freeze hypotheses, prompts, expected answers, category labels, scoring rubric,
sampling settings and stop rules before running. Separate developmental cases
from a fresh 50-case holdout and screen against accessible prior datasets;
inaccessible training exposure remains unknown. Use an independent label-masked
reviewer where possible; disclose prior exposure and style leakage otherwise.

Use physical 900MiB OS headroom, the existing sole reservation ledger, 85 C
experiment abort, owned isolated jobs and a whole-request 180-second deadline.
Never count swap as admission capacity. No global cache dropping, unrelated app
kills, private traces, generated-code execution, paid cloud experiments or push.
Keep sampler/template/runtime/model hashes with results. Derive token caps from
measured load/prefill/decode, derating and margin; a capped run without a final
answer fails completion. Report per-category quality, abstention, correctness,
latency, actual executor, sampled physical lows and peak/RSS provenance.

These are proposed screening gates, not already-achieved acceptance:

1. **Evaluation and Laya label audit first.** Re-score old outputs for rubric
   reliability only. Freeze a fresh paired holdout; require at least 0.8 agreement
   kappa on a predeclared review subset before interpreting a model comparison.
   Report discordant pairs, counts and uncertainty, not overlapping intervals as
   a significance test. Audit positive-class semantics and fitted class order.
   Stop for ambiguous rubrics or insufficient independent task coverage.
   False success: repeated synthetic tasks, model-style clues, post-hoc relabeling.

2. **Planner structure versus intent.** Installed CLI exposes JSON-schema
   decoding; current backend requests a generic JSON object, not this proposed
   schema. Test a common prompt/schema in free versus constrained decoding first;
   then test goal/constraint provenance as a separate factor. Include explicit
   and implicit live needs, static knowledge, computation, forbidden web,
   private requests, quoted instructions and dependencies. Use at least 30
   developmental cases and three fixed seeds, fixed kernel/cap/template/sampler.
   Promote only if paired intent scores improve without new privacy/dependency
   failures or worse missed-web/unnecessary-web rates, inside the deadline.
   Stop after the preregistered matrix if gain is absent or admission fails.
   False success: schema compliance, safe boilerplate or always selecting no-web.

3. **Procedure exemplars before new models.** Compare zero-shot, generic concise
   procedure, matched vetted worked example and equal-length irrelevant example.
   Test changed numbers/entities plus missing-input and unit-mismatch cases.
   Require paired gains over both controls without copying exemplar constants,
   invented assumptions or increased inappropriate abstention. Measure prefill
   cost and whole-request time; stop if only formatting improves. This is an
   established prompting direction, not a new compression breakthrough.

4. **Bounded reasoning compute.** Compare single answer, bounded thinking and
   at most three sequential samples with a preregistered voting/early-stop rule.
   Never run three models concurrently to manufacture speed. Require a better
   quality/latency tradeoff on fresh cases within one 180-second request budget.
   Stop when calibrated time cannot fit or no paired gain appears. Agreement is
   not verification; correlated mistakes can produce a confident wrong majority.

5. **Intent checking as a hypothesis.** Test plan-to-request restatement against
   a cheap constraint baseline on labeled omission cases. Require better omission
   recall with false-positive rate no higher than the baseline and affordable
   token cost. Keyword/span matches are veto signals only, never semantic proof.

6. **Runtime memory versus speed factorial.** Repack on/off crossed with safely
   admissible caps; then context/batch/KV types one factor at a time. Randomize
   arm order, record actual warmth rather than claim cold starts, retain originals.
   Measure physical lows, anon/file RSS, PSI, refaults, I/O and decode counters.
   Choose only a repeated quality-preserving speed/memory improvement. Separate
   greedy token-agreement diagnostics from recommended non-greedy quality runs.
   Stop an inadmissible arm; do not lower headroom to complete the matrix.

7. **Model-selected validated tools.** Compare web/calculator/none selection
   against majority and keyword baselines, including implicit and adversarial
   needs. Require better category-sensitive selection and end-to-end correctness,
   no private/network boundary breach and bounded latency. Deterministic tool
   arithmetic remains separate from model reasoning. Do not execute arbitrary
   generated code. A failed selector does not authorize silent policy changes.

8. **Learned routing after audit.** Compare grouped holdouts against majority and
   hardware heuristics, calibration and cost-weighted utility. Promote only on
   independent measured traces, not generator-derived quality/latency labels.
   Keep Laya shadow-only if gains or safety evidence are missing; no duplicate
   training job. Unknown capability remains unknown, not inferred difficulty.

9. **Conditional native MoE tracing.** Only if a quality-eligible admitted native
   MoE warrants it. Validate instrument overhead/token agreement before LRU/LFU
   replay across capacities and diverse traces. Cache replay is not live speed.
   Stop if transfer cost/locality cannot improve the measured frontier. Granite
   traces cannot prove larger-model locality. Arbitrary expert transplantation,
   untrained layer surgery and SSD swap are not quality-preserving shortcuts.

## Additional architectural audit found in repository research

FORMULA_RESEARCH.md is a proposal, not current implementation: FORMULA.md is the
current uncalibrated geometric hardware-headroom display. Do not migrate to a
bottleneck score without trace-based false-admission/false-rejection evidence.
Its proposed available-RAM calculation must avoid subtracting already-resident
physical pages twice; ledger reservations and measured residency need explicit
accounting semantics. Shared production admission now enforces at most85 C with
invalid-setting and mid-request cancellation regressions; historical90 C thermal
headroom display remains uncalibrated and is not admission. Do not silently redefine the user's minimum local
model task as a deterministic tool call; strict local-model mode must block
honestly when no model is safely admitted, rather than manufacture dummy work.

## Release phases and research closure

1. **Research-led laptop core:** bounded candidate selection, planner fidelity,
   safe admission, intact-task fallback, dependency orchestration, cancellation,
   private boundaries, conservative memory envelopes, sustained workload and
   diverse live acceptance. Ship only evaluated task classes with explicit limits.
2. **Validated agentic workflows:** model-selected tools, bounded graph planning,
   retrieval/evidence verification and additional separately gated tool families.
3. **Memory and private-workspace features:** session memory, deliberate Obsidian
   promotion/RAG, private folders/PIN and consent boundaries; not current claims.
4. **Specialists and learning:** subject models, measured routing learning,
   distillation/training and MoE experiments only where their own gates succeed.
5. **Portability:** other devices after laptop acceptance, not the current target.

This consolidates the inspected architecture, formula, specialist, reasoning,
privacy, tool and acceptance documents. It does not claim exhaustive recovery of
every historical conversation/Plan C archive. Later features still require
safety research and testing. Close each bounded experiment as supported,
unsupported or blocked; do not expand forever. Unmet acceptance gates block
release, not the existence of unanswered optional research questions.

## Primary sources checked (external results are not CHLOQ measurements)

- Guided structured generation: https://arxiv.org/abs/2307.09702
- Worked reasoning exemplars: https://arxiv.org/abs/2201.11903
- Self-consistency: https://arxiv.org/abs/2203.11171
- Budget forcing, including trained 32B experiments rather than our small model:
  https://arxiv.org/abs/2501.19393
- Runtime options: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- Qwen sampler guidance: https://huggingface.co/Qwen/Qwen3-1.7B
- Qwen configuration: https://huggingface.co/Qwen/Qwen3-1.7B/blob/main/config.json
- Native MoE offloading: https://arxiv.org/abs/2401.14361
- Flash-specific inference research: https://arxiv.org/abs/2312.11514

Qwen's published 28 layers, 8 KV heads and head dimension 128 give f16 K+V
geometry 2*28*8*128*2 = 114688 bytes/token (112KiB). Four hundred tokens are
43.75MiB of logical cache, not measured added RSS: runtime context allocation,
padding and configured caches determine actual memory. Confirm in runtime logs.


## 2026-10-28 continuation after invocation-policy investigation

The original research questions above remain open. The application invocation
gateway repair closes demonstrated policy fragmentation without qualifying model
reasoning or replacing the native resource ledger. Preserve independent review
and raw control-flow evidence. Next execute the
[shared interaction-budget protocol](evidence/PHASE1_SHARED_BUDGET_RESEARCH_PROTOCOL_2026_10_28.md),
then bounded raw-context/planning experiments against intact and cheap
constraint-veto controls under equal total compute. Do not claim policy test
passes as reasoning or laptop acceptance, or defer unrelated research solely
because production GGUFs are absent. The gateway report records exact coverage
and remaining diagnostic/raw-transport boundaries.

## 2026-10-29 bounded shared-budget increment

The frozen shared interaction protocol has now been implemented and tested as
software policy. See [the evidence report](evidence/PHASE1_SHARED_INTERACTION_BUDGET_2026_10_29.md)
for actual statuses, failures, reviewer findings and limits. This does not close
reasoning or hardware gates. Stop after this increment; review it before starting
bounded raw-history fidelity, then the equal-budget intact/decomposed controls.
No conversation-aware planning implementation is included.

## 2026-10-29 conversation-context transport factor

Shared-budget policy is provisionally complete with its observer-alignment,
simulated quiescence, uncalibrated caps and absent laptop-performance limits.
The next bounded factor preserves received raw history to planner+validator; see
[context-fidelity report](evidence/PHASE1_CONTEXT_FIDELITY_2026_10_29.md).
No semantic quality, validator-rubric, full browser/worker context or reasoning
acceptance follows. New30 public developmental cases materialize the historical
30×3 target, not a recovered corpus; existing pilots stay intact. Four-arm model
comparison and fresh50 holdout remain blocked/unopened. Review this increment
before choosing the next raw-context loss or running a qualified pinned model.
