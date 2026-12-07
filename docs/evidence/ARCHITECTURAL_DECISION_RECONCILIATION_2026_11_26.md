# Embedded architectural choices and attribution — 2026-11-26

**Seven current policy groups require revalidation against the recovered goals.**
There is no defensible numeric total of decisions *caused by incorrect context*
from the available evidence. This is a code-backed inventory, not seven proven
mistakes, seven independently established causes, or an attribution of all code
to Cloud Codex. Some choices existed at the visible history boundary; Git author
accounts do not identify which AI proposed a decision or why it was adopted.

| Current policy group | Where embedded | Reconciliation needed |
| --- | --- | --- |
| Fixed 3B planning/validation/helper roles | backend/modelInvocation.js localTier; taskDecomposer.js and decompositionValidator.js calls | Original small-router/LoRA history and rejected redundant planning chain must be considered; configured 3B is not a measured optimal planner |
| Model-reported 0–100 task complexity | taskDecomposer.js schema/prompt, executionOrchestrator.js | Not the recovered Qwen LoRA five-factor 20–980 scorer; neither scale is measured per-model correctness/resource cost |
| Validator self-report can authorize rewrites | backend/validationPolicy.js canAuthorizeRewrite, confidence >=0.8 | Structural checks and uncalibrated confidence do not establish preserved intent; actual semantic failures remain |
| Static task/type-to-parameter-tier mapping | backend/modelRegistry.js preferredTierForTask | Size/type thresholds remain heuristics, not capability passports backed by representative model/device outcomes |
| Ordinary 3B/4B thinking disabled | backend/localRuntime.js default chat_template_kwargs | Baseline configuration is separate from a justified quality/latency choice; the existing opt-in reasoning study and user emphasis on intrinsic reasoning must be respected |
| Hardware-only relative-headroom score | backend/hardwareVector.js calculateHardwareCapacity | Explicitly uncalibrated geometric score, separate from actual admission; not absolute universal compute capability or the requested calibrated task/model demand comparison |
| Multi-task final answer may concatenate outputs | frontend/app.js selectFinalAnswer | An explicit dependency-covering compiler is selected when available; otherwise completed outputs get headings. This preserves visibility but does not guarantee one requested final format or reconcile contradictory answers |

The grouping is explicit: planner and validator role gates count as one policy;
tier thresholds as one; final selection as one. It does not inflate the count
with each constant, missing research feature or old bug.

## Historical provenance checked

- Fixed helper-role checks trace to gateway commit 828e21c8 (October28).
- Rewrite-authorization predicate traces to 1ec65eeb (October4). It improved an
  invented structural-confidence fallback; it was not presented as calibrated
  semantics, and undoing it blindly would discard a legitimate repair.
- Main preferred-tier thresholds exist at visible boundary f88e3e3; later commits
  separately added conservative micro/unknown handling. Their prehistory cannot
  be attributed from blame alone.
- Ordinary thinking-off branch traces to e9b1c870 (October3), with opt-in study
  settings separate. This is not proof its rationale was forgetting user intent.
- Hardware score and final selection are explicit current-source contracts;
  newer admission and literal-history repairs must not be replaced by older
  archived descriptions.

## What is established versus not established

Established: context recovery overlooked the original scorer and underrepresented
some goals; this was repaired in the context entrypoint and roadmap. Established:
the above policies still exist and quality studies failed their gates. Not
established: every policy was originally created by Cloud Codex, that a particular
miss caused each choice, or that restoring an old model roster would improve it.
Missing matching LoRA weights/evaluation is a real recovery gap; nonintegration
alone does not prove the old scorer was qualified and deliberately ignored.

Not embedded as adopted architecture: DistilBERT (owner identifies a Gemini false
trail), the six proposed research mechanisms, trained modular neuron gates as the
live router, or the planned subagent provider as a production service. Current
Laya is a shadow sidecar; historical fitted Laya and Qwen scorer are distinct.

Already repaired findings—including outbound fail-closed enforcement, hardware
routing veto precedence, cancelled queue slots and native owned-process/auth
controls—are not counted as present context-driven defects. Preserved software
safety improvements remain valid even though answer-quality acceptance is open.

## Next action

Revalidate decisions with bounded matched experiments, original-intent/authority
regressions, per-model capabilities/costs and the existing diverse reasoning
protocol. Do not mass-rewrite architecture based on a guessed mistake count.
The subagent-provider diagnostic now has actual handoff evidence, but does not
calibrate any of these seven decisions or qualify Gemini/Claude API behavior.
