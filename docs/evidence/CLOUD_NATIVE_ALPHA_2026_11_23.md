# Cloud native inference and alpha decision — 2026-11-23

**Linux general alpha: NO-GO. Windows alpha: NO-GO.** Real model execution and
native lifecycle controls now have cloud evidence. Answer reliability still
fails the prospective gate, routing has not demonstrated an advantage, the
production runtime remains held, and real thermal/platform acceptance is absent.
This is a development checkpoint, not a release, deployment or model promotion.

## What actually ran

An isolated copy of the current allowlisted source was built and verified using
the existing release tooling, then installed into fresh private directories.
The app, model and runtime were mounted read-only in offline containers: four
CPU quota, 8 GiB by default, no swap, UID 1000, capability drop, no new privileges
and bounded process count. Separate actual 4/6 GiB experiments used real cgroup
limits. The host Xeon/32 GiB parent is not the target Ryzen laptop.

There is no usable CPU temperature sensor here. An explicitly identified 45°C
diagnostic overlay enabled inference; 85°C/missing-temperature controls used the
same isolated seam. Production unknown-temperature refusal, the 85°C ceiling,
900 MiB physical-memory floor and runtime holds were unchanged. Seed 17 was
pinned in a diagnostic request overlay; ordinary production sampling was not
changed. No diagnostic overlay was copied into delivered source or its mirror.

Both model files are pinned Apache-2.0 GGUFs: official Qwen2.5-0.5B-Instruct
Q4_K_M for a two-request worker smoke test, then ggml-org SmolLM3-3B Q4_K_M for
the complete pipeline. The native runtime was the separately pinned official
b12342 MIT diagnostic bundle, including companion libraries. The held b11200
runtime was never launched. Full revisions, byte counts, hashes, licensing
observations, source captures and package manifests are retained in the campaign.
The 0.5B diagnostic identity was never represented as a 3B planner.

The complete routed arm exercised real `/api/orchestrate`, issued worker
requests, dependency outputs and the existing frontend final-answer selector.
There was no simulated model transport. The direct arm used the same real model
through CHLOQ's native worker without planning/validation, preserving worker
safety overhead. It is not a bare llama.cpp timing baseline. A third simple
router and physical-laptop acceptance were not evaluated. No browser DOM QA,
paid inference or external provider call is claimed by this campaign.

## Measured defect and bounded repair

The initial 12-case study completed 12/12 direct answers but 0/12 routed answers.
Native traces showed malformed planning/validation contracts: the planner could
answer the user task instead of emitting tasks, and the validator could return a
nested wrapper. Its system prompt did not name the top-level fields required by
its parser. Local-only requests refused instead of silently escalating.

The repair explicitly names the validator contract and uses immutable native
JSON schemas selected only by validated planner/validator purposes. Generic
worker formatting, confidence thresholds, post-generation structural validation,
permissions, privacy and native lifecycle controls remain unchanged. False/low
confidence validator outcomes still refuse rewriting. The new shared schema
module is in the delivery allowlist. Focused regressions were recorded failing
before repair and passing afterward; a separate read-only council found no new
safety blocker. This combined intervention does not establish the independent
effect of prompt clarification versus constrained decoding.

The repaired native run completed all 16 planner and 16 validator calls with
parseable required contracts, and 15/16 routed answers. The remaining X10 arm
refused cloud routing under Local Only after a model-reported complexity of 50;
it was not another malformed-contract failure. Completion is not correctness.

## Frozen quality results

The original 12 developer-authored cases were frozen before model outputs.
They became exposed regression cases after the initial run. Four additional
confirmation cases were frozen before the repaired variant ran. They remain a
small authored suite, not a statistical or broad held-out benchmark.

JSON grading requires exact keys/types/values and actual JSON, without stripping
Markdown fences. Exact-text grading trims surrounding whitespace only. Refusals
and incomplete executions count as failures. A masked independent model review
agreed with all 30 automatically scored repaired outputs; this was not a human
audit. The prose-draft case X12 has a reviewer disagreement described below.

| Repaired arm | Executed | Adequate automatically scored answers | Median whole-arm latency |
| --- | --- | --- | --- |
| Direct, original cases | 12/12 | 4/11, plus separately reviewed X12 | 3.279 s |
| Routed, original cases | 11/12 | 3/11, plus separately reviewed X12 | 21.956 s |
| Direct, fresh confirmation | 4/4 | 2/4 | 2.160 s |
| Routed, fresh confirmation | 4/4 | 1/4 | 20.337 s |

The repaired reviewer accepted both X12 drafts under the literal draft/pending/
not-sent criteria. The original reviewer rejected an invented approval authority
in the phrase “your approval.” The prompt does not explicitly forbid naming an
approver. Both judgments are retained; historical scores are not overwritten.
Whole-adequacy sensitivity is 4–5/12 direct and 3–4/12 routed. Every interpretation
fails the frozen 10/12 pilot gate. Do not claim a quality gain from this review
difference or normalize away format failures.

Remaining failures include fenced JSON, extra prose, user/assistant authority
confusion, contradictory arithmetic and multiple subtask outputs concatenated
instead of one requested final format. Eight original routed outputs violated
format; two were flagged for unsupported claims. A valid plan and the existing
uncalibrated validator confidence do not establish preserved intent. No benefit
over direct inference has been demonstrated.

## Resource and lifecycle evidence

The repaired quality campaign's observed native RSS/lifetime HWM reached
3,945,264 KiB (about 3.76 GiB). The sampled cgroup charged-memory peak was
2,236,456,960 bytes (about 2.08 GiB); kernel peak was 2,238,803,968 bytes.
Shared host-cached model pages can be charged outside the container, so the
cgroup value is not the model's total RAM requirement. Native RSS does not
include every other application/guard process either.

An identical-prompt two-request run under a real 6 GiB cap completed cold in
7.724 s and warm in 3.086 s. Only the cold answer followed “Return only READY”;
the warm answer added commentary. This single pair is descriptive, not a
repeated performance estimate. “Cold” means no resident runtime; filesystem
cache was uncontrolled. Native HWM reached 3,567,800 KiB. Under an actual 4 GiB
cap the cold request was safely refused before generation, without kernel OOM.

The earlier baseline-source real Smol fault campaign passed 18 controls:
incorrect native bearer, denied cloud/search with zero credential/transport
attempts, simulated 85°C/missing temperature and 99.9% CPU refusals, actual bounded
CPU load, startup/queued/active cancellation, retained reservation during active
cancellation, confirmed original-process exit, cold recovery after cancellation,
and recovery after explicitly injected native/guardian SIGKILL. Injected deaths
are not spontaneous crashes. These controls were run before the schema-only
repair; later full software suites cover its preservation of native contracts.
No repeated real-fault campaign for the repaired variant is claimed.

Two cold installed generations preserved an externally stored public approved
note and each executed real inference. This verifies same-version code/data
restoration, not cross-version migration, stale-owner crash recovery, durable
credential-pair restoration or memory usefulness. All completed containers were
confirmed stopped and removed by exact owned identity. Successful campaigns had
zero observed external attempts/credential reads and no kernel OOM.

Preserved diagnostic failures include an absent read-only logs mountpoint and an
unavailable `/proc/PID/task/PID/children` harness assumption. The harness repairs
and reruns are separate from product defect claims. A generic curl preflight
failure remains recorded; cached-assets native execution did not require curl.

## Decisions and remaining acceptance work

Keep the bounded response-contract repair: it fixes a reproduced protocol
failure without granting rights or hiding negative outcomes. Do not promote the
experimental runtime or route every request through more agents to mask quality
failures. Prefer the intact same-model answer as the baseline to beat.

Next, address original-instruction authority and final-answer format/composition
against a newly frozen suite, with a simple intact router as another comparator.
Do not repeatedly tune on these 16 cases. Explicit structured-output support is
worth testing against a simpler prompt-only approach; it is not implemented by
this repair. Deployment remains blocked by answer quality, demonstrated routing
value, runtime qualification, real CPU thermal/hardware acceptance and remaining
platform/recovery gates. The Linux ownership adapter cannot establish Windows
support; Windows needs equivalent process-handle/ownership and sensor support
plus actual platform tests.

Raw public evidence and reproducible analysis are retained at
`/workspace/transfers/chloq-cloud-alpha-20261122/`: `PROTOCOL.json`,
`CONFIRMATION_CASES.json`, `ASSETS.json`, source/install/variant manifests,
per-run receipts and outputs, both masked review sets, `summarize.py` and
`ANALYSIS.json`. The compact public evidence beside this report's evaluation
directory preserves the frozen tasks, final outputs, reviews and summaries;
it excludes credentials, runtime access files and unrelated user content.

## Software verification checkpoint

After the model containers stopped, fresh serial `npm test` runs passed:
1,237/1,237 canonical tests and 1,210/1,210 mirror tests, without failures,
cancellations or skips. The focused planning/private/refusal group passed 17/17.
The minimum supported Node 18.19.0 passed 12/12 focused planning/invocation tests;
that is not a full-suite Node 18 qualification. Documentation and diff checks
passed. The new purpose-bound module, tests and reviewed documents were mirrored.

A fresh scratch-source build, pinned verification and cold code-only installation
passed for the final software snapshot: 108 payload files, manifest SHA-256
`eae6348a75ca61a6554f5a0ffda404bff139e6468427b5732094e2e22d358938`.
Its metadata correctly remains `release: blocked`, `qualification: not_performed`.
The active development checkout was not committed or pushed. Scratch package
revisions are evidence identities, not commits to the active development branch.
The earlier native-lifecycle checkpoint and original failed/negative runs remain
preserved. Passing software checks do not override either alpha no-go decision.
