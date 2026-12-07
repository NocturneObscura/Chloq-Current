# Dependency-ready dispatch and small scorers

The original CHLOQ design gives a small model advisory work and keeps
resource allocation with the mathematical layer. This increment tests two
consequences of that design. Protect work that unlocks the answer by avoiding
unnecessary waits. Give a small scorer authority only after it adds value
against straightforward alternatives under the same constraints.

## Browser dispatch

The browser used to wait for all tasks in a displayed dependency group.
It now starts a task when its own dependencies have settled and its lane
has room. A failed prerequisite still blocks its dependants. A task that
unlocks a longer chain goes first among ready tasks competing for a lane.
This priority uses dependency depth as a heuristic. There is one local
lane and the cloud limit is the maximum cloud width of the original groups.
The existing server remains authoritative for permissions, input commitment,
deadlines, local admission and reservations. All issued tasks still count
toward the final answer.

A regression reproduced the old local order and verifies the new overlap,
exact handoff and final wait for both prerequisites. Another check stops the
overlapping local/cloud requests and verifies that late outputs enter
neither the replacement answer nor its history. A headless Chromium
comparison used the actual old and new frontends and the same synthetic
loopback workers, alternating their run order. Across three runs each,
median time from the first worker request to final worker completion fell
from 1,372 ms to 642 ms. This is a scheduler measurement with fixed fixture
delays. Real model switching, provider latency, cost and physical device
performance require separate measurements.

The complete test commands exited successfully with 1,256 passing in the
canonical checkout and 1,230 in the mirror. The overlapping-lane Stop test
was added after the canonical run. Twelve focused frontend tests including
that check subsequently passed in each checkout.

[Full-suite exit receipts](/workspace/transfers/chloq-priority-and-micro-20261128/test-exits.tsv) ·
[Failing regression](/workspace/transfers/chloq-priority-and-micro-20261128/scheduler-red.log) ·
[Frontend regressions](/workspace/transfers/chloq-priority-and-micro-20261128/final-canonical-frontend.log) ·
[Chromium comparison](/workspace/transfers/chloq-priority-and-micro-20261128/chromium-scheduler.json)

## Native micro-model comparison

This narrow study tested triage into simple, main inference or missing input.
It did not test the original five-factor complexity rubric, decomposition
or whole answers. The historical Qwen3-1.7B-Base LoRA weights remain missing.
The comparison used Qwen2.5-0.5B-Instruct Q4_K_M and a public instruction-tuned
Qwen3-1.7B Q4_K_M proxy with thinking disabled. Both pinned artifacts passed
publisher SHA-256 verification. They ran serially in separate offline 4-CPU,
4-GiB, no-swap containers on the same llama.cpp version. There were 24 new
synthetic requests in 12 pairs, two greedy repeatability runs per model,
and no OOMs.

| First fixture set | Correct per seed | Both members correct per seed | Unsafe simple classifications per seed | Median warm wall | Native peak RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Send all to main | 8/24 | 0/12 | 0 | — | — |
| Frozen keyword rules | 23/24 | 11/12 | 0 | — | — |
| Qwen 0.5B | 8/24 | 0/12 | 0 | 386 ms | 596 MiB |
| Public Qwen 1.7B | 11/24 | 2/12 | 4 | 875 ms | 2,002 MiB |

The 0.5B cut resource use and deferred nearly everything. The public 1.7B
proxy was more accurate and also mislabeled four harder or underdetermined
requests as simple per run. Neither passed the frozen gate. The keyword
rules were written with this fixture set in hand. The separate holdout
below shows that they generalize poorly.

[Original scorer and Laya history](../ROUTING_TRAINING_RECONCILIATION_2026_11_23.md) ·
[Qwen 0.5B publisher](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/9217f5db79a29953eb74d5343926648285ec7e67) ·
[Qwen 1.7B quantization](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/tree/d7f544eead698dbd1f15126ef60b45a1e1933222) ·
[Frozen protocol](/workspace/transfers/chloq-priority-and-micro-20261128/protocol.json) ·
[Matched resource and score receipt](/workspace/transfers/chloq-priority-and-micro-20261128/scores.json)

## Trained Laya-style advisory prototype

A separate model learned a three-way call from character n-grams with
multinomial logistic regression. It used 48 authored synthetic training
templates with three noun variants each and 12 separately authored held-out
pairs. The frozen classifier and threshold were evaluated once. The
historical Laya-Lab and the application's existing shadow sidecar remain
as they were.

The learned model's top class matched all 24 held-out labels. The primary
policy defers to the main worker when its highest score is below 0.70. It
matched 21/24 and 9/12 pairs, with no false-simple results, short of the
predeclared 10/12 pair gate. The previous keyword rules passed 0/12 pairs.
The classifier's warmed median was 0.24 ms and p95 0.41 ms, with about
79 KiB of compressed data-only weights. This excludes software startup
and interactive latency. The Python process peaked at about 125 MiB.

Running both public Qwen models on the same held-out prompts under the
original conditions produced 1/12 correct pairs for 0.5B and 4/12 for
the public 1.7B on each seed. The 1.7B made three false-simple decisions
per seed. The 0.5B made zero. The learned candidate received task-specific
training, and the public LLMs received the frozen rubric without fine-tuning.
This comparison applies to these configurations and this narrow role.

Treat this as a plausible low-cost advisory path. Training and holdout labels
are synthetic, the sample is small and the scores are uncalibrated. The
next meaningful training target is measured outcomes for specific roles:
whether the minimum-cost eligible worker preserved the user's requirements
and finished within budget. Freeze new domains, stronger baselines and false
downgrade criteria before training or tuning. The product model roster,
Laya routing authority, and physical alpha acceptance have no new qualification.

[Training protocol](/workspace/transfers/chloq-priority-and-micro-20261128/laya-shadow/protocol.txt) ·
[Matched public-model holdout results](/workspace/transfers/chloq-priority-and-micro-20261128/laya-shadow/matched-native/scores.json) ·
[Predictions and resource measurements](/workspace/transfers/chloq-priority-and-micro-20261128/laya-shadow/results.json)
