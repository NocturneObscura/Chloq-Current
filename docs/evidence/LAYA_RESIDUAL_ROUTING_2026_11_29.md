# Laya baseline-anchored routing trial

The earlier numeric Laya experiment scored some correct responses above
incorrect ones. Its scores never crossed the experimental threshold, so it
made no routing changes. This trial gives the learner a measured starting
point and tests worker choice on the same request, in addition to global
prediction quality.

The score uses the existing task-demand factors and independently measured
worker capability. The measured success fraction for the applicable slice
is the initial estimate. A small ridge logistic fit learns a correction on
48 earlier task-profile outcome labels. Inputs are numeric task scores,
an explicit missing-fact flag and numeric capability scores. The program
uses worker identity only to join outcomes, never as an estimator input.
Hardware grades, policy, residency and cost are independent of the fit.

## Verification design

The model is trained on 16 development prompts across three profiles.
Independent raw capability measurements come from eight other prompts.
The prior 12-case cohort is a retrospective lab safety audit. The new
test freezes 12 exact-answer requests in six pairs and checks both seeds
for all three workers. Task factors and explicit missing facts are author
annotations. This study does not qualify a prompt-to-scores extractor.

The policy selects a cheaper worker only when its score is at least 0.75.
Qualifying worker choices use measured cost order. Its gate checks
comparative harm and absolute correctness. The statistical risk check
counts each task family once. A family counts as a failure when an
alternative, wherever selected, fails either run. For the two candidate
policies across three slices, under the comparable independent-family
assumption, a 95% simultaneous one-sided check of a 5% error target
needs at least 94 zero-error families for a single slice. The small
historical audit cannot establish such a bound on user traffic. These are
research thresholds for this screening experiment.

The native comparison uses same-profile code-only installation and
pinned public model files, separate warm resident blocks, four CPUs,
8 GiB and zero swap. It simulates CPU temperature and disables both
outbound capabilities. Work-time estimates use observed warm components.
They exclude run-to-run model switching, hardware transfer and provider
charges. The retrospective gate data were historically visible, though
separate from the fitted rows. The new comparison uses unseen fixtures.

[Frozen protocol](/workspace/transfers/chloq-laya-baseline-residual-20261129/PROTOCOL.md) ·
[Frozen fresh cases](/workspace/transfers/chloq-laya-baseline-residual-20261129/CASES.json) ·
[Model weights and policy choices](/workspace/transfers/chloq-laya-baseline-residual-20261129/frozen-policy.json)

## Fresh results

All 72 scored local worker requests and six warmups were issued in owned
diagnostic blocks. All six app and container stops were verified. No
outbound requests, credential reads, OOM kills or unreleased reservations
were observed. Temperature controls created no worker dispatch.

| Numeric candidate | Brier probability error | Better worker ordered first on the same task | Cheaper substitutions |
| --- | ---: | ---: | ---: |
| Previous unanchored fit | 0.1779 | 8/10 | 0 |
| Direct measured capability | 0.1626 | 8/10 | 3 |
| Baseline-anchored fit | 0.1579 | 8/10 | 0 |

Brier error improved slightly with the learned correction. The correction
did not improve the ordering within same-task disagreements and made
zero cheaper substitutions at the frozen threshold. The direct rule
substituted for three explicit missing-evidence tasks and preserved the
same eight exact reference successes on each seed. This gave an
estimated 2.1–3.6% lower warm-component time. The retrospective safety
audit contained two zero-error families for that slice, so the proposed
research gate rejected all substitutions. The learned fit did not meet
the prospective decision gate.

Eight of twelve tasks had a worker that passed both seeds. The reference
passed those same eight. This leaves no additional repeatably correct
answer that a router could recover with these available workers. One
scored prompt used “final label” to mean the last displayed label but
could reasonably mean the current label. All workers chose the current
label in both runs. The frozen scorer retains its original expected
answer. Excluding that prompt descriptively leaves 8/11 for both the
reference and any-worker ceiling, and narrows the residual model's Brier
advantage from 0.0047 to 0.0007. The routing verdict is unchanged.

[Full scored results](/workspace/transfers/chloq-laya-baseline-residual-20261129/results.json) ·
[Ambiguous-prompt sensitivity](/workspace/transfers/chloq-laya-baseline-residual-20261129/ambiguous-case-sensitivity.json) ·
[Verified worker receipts](/workspace/transfers/chloq-laya-baseline-residual-20261129/verified-observations.json)

## Actual model residency cost

A separate ten-request sequence alternated small and reference workers in one
installed diagnostic app. Both pinned model assets were mounted. Exact
process-identity checks confirmed model changes on switched requests and the
same resident process on warm repeats. All ten returned the required tag, and
the owned app and container stopped cleanly. It used the same CPU, RAM and
network limits as the scoring blocks.

| Destination worker | Warm median | Switched median |
| --- | ---: | ---: |
| Qwen 0.5B | 0.90 s | 2.60 s |
| Reference Qwen 4B | 1.23 s | 7.18 s |

Each switched median uses two samples. This measures a short interactive
fixture and includes runtime transition, admission checks and inference. The
return to 4B alone added about 5.95 s compared with a warm reference call.
That exceeds the 2.00–2.25 s gross warm saving accumulated by all three
substitutions across twelve tasks. This compares components from two
experiments, rather than a replayed end-to-end scheduling run. It illustrates
why candidate ranking needs residency and expected future demand as separate
cost inputs.

## Decision

Keep Laya as a candidate ranking signal. The direct capability rule remains
the comparison baseline. The strongest route changes to pursue are tasks
with reliably different worker outcomes or independently checkable results.
For a choice between eligible workers, measure the total time to a usable
answer, including model transitions and their effect on the next request.
Qualify this on fresh task families that distinguish worker capability.
The learned fit, direct substitutions and research risk bounds have no
production authority.

[Actual switch receipts](/workspace/transfers/chloq-laya-baseline-residual-20261129/switch/state/switch-results.json) ·
[Switch medians and gross savings](/workspace/transfers/chloq-laya-baseline-residual-20261129/switch/summary.json)
