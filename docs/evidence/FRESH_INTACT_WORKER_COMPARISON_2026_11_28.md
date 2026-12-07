# Fresh intact local worker comparison

2026-11-28. Compare SmolLM3-3B and Qwen3-4B-Instruct-2507, both Q4_K_M, as
standalone answer workers. The original Qwen3-1.7B-Base LoRA was trained for
task cost estimation. The available historical files include a training corpus
and partial checkpoint metadata. The matching adapter weights and held-out
results remain unavailable. [Training reconciliation](../ROUTING_TRAINING_RECONCILIATION_2026_11_23.md)

## Design and execution

Twelve fresh fictional questions span deduction, authority, missing information
and assembly. Both models receive each complete question twice, with seeds 17
and 29, the same system prompt, thinking disabled and the same sampling settings.
Each block has one excluded warmup. The frozen screen requires at least 10/12
whole answers and 2/3 in each family at each seed before advancing to independent
confirmation. Whole answers must be correct, complete and bare JSON. The separate
content score allows one enclosing JSON fence and credits the required values.
[Frozen protocol](/workspace/transfers/chloq-fresh-worker-comparison-20261128/PROTOCOL.json)

The real HTTP task and native runner use verified installation snapshot
`8e3728b` with explicit diagnostic overlays for the model registry, sampler
and a synthetic 45°C reading. The containers enforce four CPUs, 8 GiB RAM,
zero swap and no egress. Native integrity verification, ownership, memory
admission and cleanup remain active. Standalone execution isolates worker
quality from planning and synthesis. The temperatures and resource limits
describe this Linux cloud experiment. Physical laptop latency, thermal
behavior and final-package acceptance need their own measurements.

## Setup failure and repair

The first 4B blocks returned `OUTBOUND_CLOUD_DENIED` after local startup failed.
They recorded 26 attempted HTTP tasks and zero 4B native dispatches, including
the warmup requests. The mounted GGUF had two hard links, which the production
verifier rejects even when its hash is correct. The verifier rejected that same
asset in isolation, then accepted a byte-identical single-link copy. The four
blocks were repeated in the original order with unchanged questions, scoring,
sampler, runtime and resource limits. The original receipts and experiment
hashes remain available.
[Blocked campaign](/workspace/transfers/chloq-fresh-worker-comparison-20261128/blocked-attempt) ·
[Copy verification](/workspace/transfers/chloq-fresh-worker-comparison-20261128/single-link-verification.log)

The failed launch also exposed a misleading response in the current app. A
local worker failure under a cloud veto now returns a structured unavailable
task with a fixed explanation. Credential resolution is skipped entirely.
Authorized fallback still uses its existing credential and provider checks.
A missing configuration gets its own explanation. The focused regression
first reproduced the false permission failure. The current source then passed
the complete npm gates with 1,248 canonical and 1,221 mirror Node tests.
[Focused reproduction](/workspace/transfers/chloq-live-evidence-guard-20261128/local-failure-red.log) ·
[Canonical suite](/workspace/transfers/chloq-live-evidence-guard-20261128/local-failure-canonical-full.log) ·
[Mirror suite](/workspace/transfers/chloq-live-evidence-guard-20261128/local-failure-mirror-full.log)

## Results

| Worker | Completed | Required values correct | Bare JSON contract | Whole answers | Median request | Median CPU | Peak sampled native RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SmolLM3-3B | 24/24 | 12/24 | 3/24 | 2/24 | 3.38 s | 9.96 CPU s | 3.52 GiB |
| Qwen3-4B-Instruct-2507 | 24/24 | 14/24 | 24/24 | 14/24 | 3.51 s | 10.76 CPU s | 4.76 GiB |

Qwen won 12 paired whole answers and lost none. After allowing a single JSON
fence for the content score, Qwen won four paired cases and lost two.
Each seed produced 7/12 whole for Qwen and 1/12 for Smol. Qwen answered all
missing-information cases correctly, but passed just 1/3 deduction and 1/3
assembly cases per seed. It repeatedly selected the correct path but reported
four minutes in place of six, and reported a total of ten jade units in place
of six. It also missed short value-format requirements within valid JSON.
The 24 attempts per model represent 12 underlying questions, so the repeated
outcomes provide no estimate of general accuracy.

The four corrected blocks recorded 52 native dispatches including four warmups,
all tied to the requested model, seed and sampler. The retained records show
no OOM kill, external traffic attempt, credential read, or stranded reservation.
All four owned containers stopped and were removed. Process-cold requests
took 7.85–8.27 s for Smol and 8.54–8.95 s for Qwen. The cgroup memory peaks
were 1.83 GiB and 2.54 GiB respectively. Shared model pages can be charged
outside a container, so use the separately observed process RSS when weighing
the added memory. The requests reused the previously downloaded assets and do
not establish disk-cache-cold startup.
[Scoring summary](/workspace/transfers/chloq-fresh-worker-comparison-20261128/SUMMARY.json) ·
[Per-case results](/workspace/transfers/chloq-fresh-worker-comparison-20261128/REPORT_DATA.json) ·
[Cross-check](/workspace/transfers/chloq-fresh-worker-comparison-20261128/AUDIT_CHECK.json) ·
[Raw run receipts](/workspace/transfers/chloq-fresh-worker-comparison-20261128/runs)

## Decision

Keep both workers out of promotion on this screen. Qwen handled strict JSON
and missing information better here, while the small gain on required values
does not justify replacing Smol by default at higher memory cost. A bare JSON
answer cannot certify its calculations. A follow-up should compare actual
answer fidelity on fresh arithmetic and assembly tasks against a simple
verified tool path where inputs are explicit. Keep open-ended reasoning
separate from that narrow path, preserve final-answer authority and test the
full router against direct inference when a worker earns independent
confirmation. Private alpha remains blocked on whole-answer acceptance,
validated target hardware and a qualified native installer/runtime.
