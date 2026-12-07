# Routing and training reconciliation — 2026-11-23

Read this before proposing new complexity scorers, routing classifiers, training
or model-selection defaults. It corrects a context-recovery failure: recent code
and handoffs were checked without reconciling the older trained scorer. A current
untrained implementation does not establish that no earlier training occurred.

## Original task-complexity scorer: preserve and recover

Owner correction, 2026-11-23: DistilBERT was a false Gemini-created trail, not
the owner's idea or an accepted component. Historical summaries mentioning it
must not be used to add it to the architecture, training inventory or roadmap.

The historical source-of-truth record at
`/workspace/Chloq/CHLOQ_SOURCE_OF_TRUTH.md:165–205` documents the actual intended
track: Qwen3-1.7B-Base with LoRA, moving from Windows scripts to a Linux CPU run
reported as 21 steps. Fresh reading of the first-chat export shows 120 examples,
a 102/18 split, 3,211,264 trainable parameters and 21 scheduled optimization
steps over three epochs. Training started, but no final predictions, MAE or
definitive completion appear before the export ends. Scheduled steps are not
verified completed updates. Matching adapter/final evaluation remain unrecovered.

Its five-factor rubric already included:

- Reasoning depth: 0–300.
- Domain specificity: 0–200.
- Ambiguity/judgment: 0–150.
- Output load: 0–200.
- Verification difficulty: 0–150.

The roughly 20–980 aggregate labels were synthetic bootstrap judgments. They are
not measured CPU time, RAM, correctness probabilities or device percentages.
Do not discard this prior work or present the same idea as a new discovery.
Do not map it blindly onto the live planner's 0–100 scale.

Available archived data was checked without copying prompt contents:

| Artifact | Verified local state | Interpretation |
| --- | --- | --- |
| `qwen_generated_dataset.jsonl` | 120 valid rows, integer cost labels 20–980; no exact prompt duplicates | Two archive copies have identical bytes; one dataset, not 240 examples |
| `curated_dataset.jsonl` | 49 valid rows, integer cost labels 25–970; no exact prompt duplicates | The historical early set is described as 48; retain this version/count discrepancy |
| `chloq-cost-scorer-lora-v2/checkpoint-4` | README, adapter config and trainer state only | No runnable adapter weight payload in this folder |

The checkpoint metadata describes **a separate Windows-stage run**: LoRA rank 8,
alpha 16, q_proj/v_proj, causal-LM task; step 4 of 12, epoch 1 of a configured
three epochs, no best evaluation metric. The v4 script proposes rank 16/alpha 32;
that configuration must not be attributed to the older checkpoint. A later
150-example generation request is not proof of a completed 150-row dataset.

On November 28, the transfer's `context/usb/USB_COVERAGE.json` exclusion
entry identified the missing Windows payload as
`CHloq 2.0 - V1/chloq-cost-scorer-lora-v2/checkpoint-4/adapter_model.safetensors`
(6,437,272 bytes), with the original retained. A search of the available cloud
transfer and attachment files and 71 archive listings found no such weight
payload. The original media is the recovery source named by the inventory.
This would recover a partial Windows scoring checkpoint. The Linux run and
held-out scorer results require separate recovery. When weights are available,
compare against the base model and a simple cost heuristic under the same
rubric, then measure downstream routing benefit on fresh cases. Answer quality
requires its own worker evaluation.

Paths, hashes, sizes and metadata are retained at
`/workspace/transfers/chloq-context-reconciliation-20261123/TRAINING_ARTIFACT_INVENTORY.json`.
Input copies are under the recovered October 18 USB context archive. Neither
datasets nor checkpoint files were modified, deserialized as executable objects,
used for new training or copied into the release payload.

## Laya quality/cost training: a different track

[The preserved label audit](evidence/laya-label-audit-2026-10-04.json) evaluates a
trained synthetic quality/cost bundle on 60 test rows from only three benchmark
groups; this does not establish the total training-set size. Model accuracy
equaled the majority baseline (49/60). Calibration
degraded AUC from about 0.804 to 0.196; the audit explicitly did not demonstrate
label inversion. Promotion was blocked. Its historical joblib payload was not
found in the checked locations during this recovery.

The current [Laya module](../backend/laya.js) is explicitly an **untrained shadow
sidecar**, with no control over routing. That statement concerns the current
module, not the absence of historical Laya training. Do not retrain the separate
owner lab or deserialize an untrusted substitute merely to fill the missing file.

## Modular neuron training: actual weights, another purpose

The separate `/workspace/chloq-modular-lab/` has real V14 predictor weights and
training evidence. Its `research/modular-language/RESULTS_V14.md` records 30
rank-32 neuron predictors, 2,027,520 parameters, trained on 256 public questions
for two epochs. It failed the useful-routing prerequisite; reported useful routed
fraction was zero. The 8,115,152-byte weight artifact is present in artifacts and
archived evidence. These gates select internal neuron activity, not task
complexity or local-versus-cloud execution. They were not integrated or promoted.

Other specialist/knowledge-transfer experiments remain separate research. Their
weights, negative results and archived freezes must be preserved, not silently
substituted for the original task scorer or treated as successful product training.

## What controls the application today

1. [The 3B decomposer](../backend/taskDecomposer.js) proposes task types,
   dependencies and an uncalibrated 0–100 complexity estimate.
2. [Routing rules](../backend/routingAlgorithm.js) and
   [orchestration](../backend/executionOrchestrator.js) choose eligible lanes and
   models using those requirements, current hardware and explicit policy.
3. [Model invocation](../backend/modelInvocation.js), native admission and the
   capacity ledger independently enforce executor identity, permissions,
   cancellation, physical RAM and thermal limits.

None of the recovered trained artifacts currently controls that path. The
[latest real native study](evidence/CLOUD_NATIVE_ALPHA_2026_11_23.md) and
[fresh comparison](evidence/WORKER_CONTRACT_STUDY_2026_11_23.md) establish execution
and quality failures, not a trained/correct complexity estimator.

## Next work and boundaries

Recover and verify the original scorer's matching adapter/base revision and
evaluation evidence before selecting a replacement or restarting its training.
The old rubric and datasets are relevant prior work. Dataset availability does
not establish that runnable trained weights or a qualified held-out result exist.
No matching adapter_model.safetensors/bin or Laya joblib was found in the checked
workspace/home paths; this says nothing about the user's laptop, USB or other
unavailable storage.

Keep **reasoning demand** distinct from **per-model execution cost**. Use the
existing rubric as an advisory prior; assess model success/constraint failures
and actual latency/RAM/context budgets empirically. Hardware and privacy gates
remain code-enforced. Do not claim a single synthetic score proves a model can
answer correctly, and do not replace physical measures with a device percentage.

The user's requested subagent-as-online-provider adapter is a separate diagnostic
handoff test. Its setup was paused when this missing context surfaced; no adapter
implementation or new provider run is claimed by this reconciliation.

## Context recovery reporting

State which sources were read, what artifacts were verified and what remains
missing. Do not say “all context recovered” after only checking recent handoffs.
Before changing a routing/training plan, reconcile this record, the master plan,
the active code and the newest evidence. Preserve disagreements and version
differences instead of filling them from memory.
