# Laya trained on a specific intermediate job

This study tests the idea that a worker can be useful at one step even if
its whole answers are less reliable. The worker selects approved record
IDs under the requested rules. Small deterministic code reads retained
original values, validates the ID format and adds the associated integer
amounts. The full answer must satisfy the same request as direct inference.
The typed table arm chooses and sums approved rows without a model.
Its strict parser abstains when the record is prose.

The model-based component target is exact ID selection on both seeds.
Unknown, out-of-order, duplicated or malformed IDs are unavailable.
An existing ID proves which source value the code used. It cannot prove
that the approval belongs in the total. Rejected helper responses can
fall back to the direct worker in the replay. Valid-looking wrong
selections remain failures. This separates arithmetic from reasoning
and does not credit an accidentally correct sum assembled from wrong IDs.

The score-only candidate learns from 10 development tasks across two worker
profiles. Capability scores come from four disjoint calibration tasks.
The dataset uses separately grouped fictional families: four calibration,
ten fit and ten fresh evaluation tasks. Inputs are numeric task-demand
ratings, role capability measurements and counts of approval modifiers.
Model identities are join keys for measurements, outside the estimator
features. The frozen cutoff is 0.75. The fit and simple measured role
baseline share the same cutoff and code-first behavior.

Both model sizes attempt the component. Qwen 4B also answers the unmodified
original question directly. The test compares same-model decomposition,
small-model component use, simple and learned selection, and exact
code-only treatment of typed data. Helpers use a 64-token cap, and the
existing direct-worker cap stays 1,024. Measurements use local inference in
a pinned diagnostic installation with four CPU quota, eight GiB, no swap
and simulated temperature. Timing is from individual resident-worker
requests. It omits native model switches and target-device behavior.

The controls cover exact signed arithmetic, table completeness and
duplicate records, empty table selections, required format and sort order,
nonexistent IDs and a plausible but semantically wrong record set. No
private records or cloud providers take part.

[Protocol](/workspace/transfers/chloq-laya-component-training-20261129/PROTOCOL.md) ·
[Frozen fixtures](/workspace/transfers/chloq-laya-component-training-20261129/CASES.json) ·
[Numeric feature specification](/workspace/transfers/chloq-laya-component-training-20261129/COMPONENT_FEATURES.md) ·
[Fit, reduced result and verification code](/workspace/transfers/chloq-laya-component-training-20261129/component_lab.py)

## Original paired result

All four native blocks completed and cleaned up. There were 96 scored helper
calls and 20 matched direct requests, plus four warmups. An independent
reducer check verified 256 generated signed tables and rejected 256 tables
with an extra row. The models used the exact same retained source values.

| Workflow or worker | Total exact answers | Prose ID sets correct | Comment |
| --- | ---: | ---: | --- |
| Qwen 4B direct whole answer | 5/20 | — | Baseline for identical prompts |
| Qwen 0.5B selects, code adds | 2/20 | 2/10 | Seventeen outputs had valid-looking but wrong IDs |
| Qwen 4B selects, code adds | 18/20 | 10/10 | Both misses were machine-readable tables |
| Code on typed tables, 4B whole answer otherwise | 11/20 | — | Safe code on every typed fixture |
| Code on typed tables, resident 4B selects on prose | 20/20 | 10/10 | Exploratory combination after first seed |

The numeric component fit had 20 training labels and 10 positives. The learned
0.5B scorer did not meet the threshold for any held-out prose case. When also
used to decide whether to give the resident 4B the narrow step, it declined
all the opportunities in this cohort. For stable prose success on 4B, its
Brier error was 0.202 versus 0.063 for the direct measured role rule. The rule
gave better guidance. The training ran and improved the target definition,
but it did not improve routing on this small dataset.

The exploratory code-first/resident combination used about 35–38% less
modeled resident worker wall time than direct 4B across the mixed fixture.
Code-only cost is excluded from that timing, as are model changes. The
prose-only improvement came from splitting semantic selection from exact
arithmetic. The same resident model handled the semantic work, so this
decomposition does not require a model switch. The original predeclared
small-model gate failed.

[Primary results](/workspace/transfers/chloq-laya-component-training-20261129/results.json) ·
[Trained numeric weights](/workspace/transfers/chloq-laya-component-training-20261129/component-weights.json) ·
[Exploratory resident workflow](/workspace/transfers/chloq-laya-component-training-20261129/resident-step-exploration.json) ·
[Reducer checks](/workspace/transfers/chloq-laya-component-training-20261129/reducer-check.json)

## Harder fresh prose confirmation

The separate confirmation covered eight new prompts over two seeds, with
32 scored model requests. It included a known-empty selection, explicitly
unresolved approval and superseded approvals. The resident 4B helper got
6/16 complete answers, up from 2/16 for direct 4B. Neither method succeeded
on any of the four unresolved-status attempts. The helper took about
3.65 s per request on both seeds versus 1.25–1.26 s for direct inference.
This does not support promotion of natural-language selection or Laya's
routing authority.

[Fresh confirmation](/workspace/transfers/chloq-laya-component-training-20261129/confirmation/results.json)

## Software integration on December 3

The explicitly typed command is integrated in the existing opt-in local
tool graph. It derives the sum only from complete supplied rows and
accepts no model-derived fields. The parser and registry independently
check the full bounded command, including duplicate IDs, unsupported
statuses and signed integers. The issued graph still checks its authority,
private binding, deadline and cancellation. A malformed table has no
calculator shortcut. The original request follows existing permission
settings, so choose Local only to disallow cloud in ordinary routing.

The allowlisted archive was cold-installed and checked in Chromium.
A separate offline test of the installed HTTP path confirmed four exact
tables including beyond-IEEE754 integers, a private total and cancellation.
A synthetic 86°C reading refused tool execution. There were no native
dispatches, external attempts, credential reads or remaining RAM
reservations. This is verified code-only Linux execution. The model
experiments and physical laptop qualification remain separate.

[New private preview archive](/workspace/transfers/chloq-typed-approval-preview-20261203/build/chloq-local-preview.tar.gz) ·
[Chromium installation smoke](/workspace/transfers/chloq-typed-approval-preview-20261203/installed-smoke.json) ·
[Installed tool HTTP results](/workspace/transfers/chloq-typed-approval-preview-20261203/tool-check/state/result.json)

## PAIR comparison and next decision

NVIDIA PAIR assigns an already-specified inference request to an available
compatible LAN node. Its published beta lists RTX, DGX Spark and Apple
M4+ as supported hardware. It has model residency and system readiness
in scheduling. CHLOQ's strongest potential advantage on the Ryzen target
is choosing how to solve the request before a model is selected, then
keeping private work on that device or using explicitly permitted cloud
work. The typed-tool result demonstrates a narrow example. The failed
prose confirmation shows the current limits. A measured PAIR comparison
would require compatible hosts and matched tasks, not vendor benchmark
numbers reused as CHLOQ evidence.

[NVIDIA PAIR official technical description](https://developer.nvidia.com/blog/nvidia-pair-virtual-inference-router-expands-available-compute-on-your-local-network/)

The actual cloud host's installed doctor reported
`TEMPERATURE_UNAVAILABLE` with the pinned 3B artifacts configured, while
the independent model verifier passed the 3B file's integrity check.
No cold production launch was attempted. Use the existing laptop acceptance
plan once real readings and target access are available. The code-only Linux
preview does not establish Windows support.

[Actual cloud readiness](/workspace/transfers/chloq-typed-approval-preview-20261203/actual-cloud-readiness.json) ·
[Installed model verification](/workspace/transfers/chloq-typed-approval-preview-20261203/actual-cloud-model-verification.log) ·
[Laptop acceptance plan](../LAPTOP_CORE_ACCEPTANCE_PLAN.md)

Both full source test commands exited zero, with 1,259 tests in the main
checkout and 1,232 in the mirror. A seeded check of the integrated typed
parser independently computed 256 exact totals and confirmed refusal of
512 malformed tables. The pre-fix regressions and installed checks are
retained with the artifacts.

[Source verification status](/workspace/transfers/chloq-laya-component-training-20261129/approval-full-status.tsv) ·
[Exact table oracle check](/workspace/transfers/chloq-typed-approval-preview-20261203/exact-oracle.json)
