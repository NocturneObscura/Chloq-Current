# Measured worker outcomes for small-model routing

A task being simple in the abstract is different from a particular worker
reliably returning the correct answer in the required format. This study
tests the second question using fresh prompts and measures how a previously
trained Laya-style classifier's unchanged recommendations would have changed
the outcome. The labels generated here are observed answers by pinned workers
and remain scoped to this experiment.

## Method

Twenty-four authored public fixture requests form twelve pairs. One member
uses a bounded transformation or lookup. Its counterpart shares a surface
cue and adds constraints or missing evidence. The worker receives the full
original request in each case. Correct completion requires the requested
exact trimmed answer. Explanatory wrappers are failures when the request
requires exact output. The raw visible outputs preserve the distinction
between formatting and content failures for review.

An installed CHLOQ build ran Qwen2.5-0.5B-Instruct, SmolLM3-3B and
Qwen3-4B-Instruct-2507 through its real direct local worker path. Each pinned
model had two matched seeds. The isolated containers used four CPUs, 8 GiB
and zero swap. The app used a diagnostic native runtime and simulated
temperature. Networking and cloud fallback were disabled. The micro model
used its supported formatting role. The two larger workers used general.
Final answers are scored separately from their HTTP execution status.
The complete runtime and rule freeze is linked below.

The learned shadow policy's data-only weights were imported without new
training. Its portable inference reproduced all 24 earlier held-out
probabilities to within 1e-12. Its nine proposed micro assignments on the
new prompts were persisted before final answer scoring. The prospective
screen required zero regressions against the main worker, at least four
safe substitutions and at least a 15% mean warm component improvement per
seed. Separate model-resident blocks exclude switching overhead. None of
these measurements establish provider pricing or physical-laptop performance.

[Frozen protocol](/workspace/transfers/chloq-worker-outcome-routing-20261128/PROTOCOL.md) ·
[Frozen questions](/workspace/transfers/chloq-worker-outcome-routing-20261128/CASES.json) ·
[Frozen Laya predictions](/workspace/transfers/chloq-worker-outcome-routing-20261128/predictions-before-scoring.json) ·
[Previous dispatch and scorer work](DEPENDENCY_DISPATCH_AND_SMALL_SCORERS_2026_11_28.md)

## Results

All six model blocks completed. The records include 144 scored requests and
six warmups. The observer recorded zero external requests, credential
reads, or held capacity at the end. All six containers exited and were
removed. The synthetic hot control never dispatched a worker.

| Arm | Correct, seed 17 | Correct, seed 29 | Correct simpler requests over both seeds |
| --- | ---: | ---: | ---: |
| Qwen 0.5B direct | 9/24 | 8/24 | 5/24 |
| SmolLM3 3B direct | 12/24 | 11/24 | 15/24 |
| Qwen 4B direct | 13/24 | 14/24 | 20/24 |
| Frozen Laya shadow, 0.5B or 4B | 9/24 | 8/24 | 10/24 across the full simple subset |
| Keyword-rule shadow, 0.5B or 4B | 13/24 | 14/24 | 20/24 across the full simple subset |

Both larger models scored 0/16 on the eight multi-constraint cases over
two seeds. The micro model scored 4/16 in that group, including cases
where the larger worker failed. These are repeated observations of the
same task set. No model passed all request types.

The frozen Laya classifier marked nine requests simple, all on the prewritten
simple side of the pairs. Accuracy on this role label did not translate
into worker reliability. The shadow policy lost five otherwise-correct
responses on seed 17 and six on seed 29. It recovered one on seed 17. It
reduced estimated mean warm time by 7.7% and 9.5%, respectively, before
any switching overhead. It missed the prospective quality, substitution
and timing gate. The only repeatable safe substitution among those picks
was a unit conversion. CHLOQ already has a deterministic tool for supported
explicit conversion requests. An input contract that bounds an operation
makes it possible to verify its output without a second model.

The rules kept the 4B answers' quality by selecting the tiny worker for
only one case, for an estimated warm wall saving of 1.2–1.5%. Even a
diagnostic decision that knows the preassigned simple labels loses eight
4B successes per seed. Keep Laya advisory and use measured per-worker
success as a training label. Add new independent tasks before evaluating
any newly trained scorer. A repeated pass within this study alone does
not qualify a role on future requests.

[Verified scores and policy comparisons](/workspace/transfers/chloq-worker-outcome-routing-20261128/summary.json) ·
[Case and worker outcomes](/workspace/transfers/chloq-worker-outcome-routing-20261128/measured-outcomes.json) ·
[Repeated outcomes with paired split guidance](/workspace/transfers/chloq-worker-outcome-routing-20261128/repeated-worker-outcomes.json)

## Updated code-only software preview

The new private Linux bundle differs from the earlier allowlisted source
snapshot only in the dependency-ready frontend. The archive and cold
installation were verified against the pinned manifest. Five Chromium
and installed-app smoke checks covered startup, simulation rejection,
local chat, restart and private-mode note refusal. A separate test used
the installed frontend with delayed fixture workers, preserving order
and handoff inputs while allowing useful overlap. Median dispatch time
was 1,371 ms with the earlier frontend and 640 ms with the installed
frontend, three runs each. This is synthetic dispatch evidence. The
installed preview does not contain model assets or promote a routing policy.

[Private software archive](/workspace/transfers/chloq-worker-outcome-routing-20261128/software-preview/build/chloq-local-preview.tar.gz) ·
[Build receipt](/workspace/transfers/chloq-worker-outcome-routing-20261128/software-preview/build.json) ·
[Installed smoke receipt](/workspace/transfers/chloq-worker-outcome-routing-20261128/software-preview/installed-smoke.json) ·
[Chromium scheduling comparison](/workspace/transfers/chloq-worker-outcome-routing-20261128/software-preview/chromium-scheduler.json)
