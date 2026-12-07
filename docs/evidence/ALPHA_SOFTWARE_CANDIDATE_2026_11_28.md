# CHLOQ private alpha software preview

The November 28, 2026 candidate is an installable Linux code-only preview. The
archive manifest retains `release: blocked` and
`qualification: not_performed`. See the [alpha checklist](../PRIVATE_ALPHA.md)
for acceptance gates and the [execution plan](../CHLOQ_EXECUTION_PLAN.md) for
the wider feature queue.

## Live and preview routing

Live HTTP planning now uses host telemetry. A Sandbox preview or explicit
simulated complexity returns a display-only plan without an interaction slot
or execution receipt. Private previews keep their local-only scope and create
no new session token. Outbound refusal checks apply to both modes. Chat keeps
the draft if it receives a preview in place of an executable plan. Legacy
standalone workers still apply their existing permissions and admission checks.

The HTTP and frontend regressions failed before the repair. Seventy focused
tests then passed. The first canonical full run exposed one shared-clock test
that could miss its local context-probe path. Its test process now supplies
deterministically idle CPU counters and checks that the local task was issued.
Image and shared-clock fixtures use synthetic planner and telemetry inputs in
their own processes. The final full suites passed 1,250 canonical and 1,223
mirror Node tests, with zero failures, cancellations or skips.
[HTTP regressions](/workspace/transfers/chloq-alpha-software-candidate-20261128/simulation-red.log) ·
[Browser-logic regression](/workspace/transfers/chloq-alpha-software-candidate-20261128/simulation-browser-red.log) ·
[Focused results](/workspace/transfers/chloq-alpha-software-candidate-20261128/simulation-focused.log) ·
[Canonical suite](/workspace/transfers/chloq-alpha-software-candidate-20261128/canonical-final.log) ·
[Mirror suite](/workspace/transfers/chloq-alpha-software-candidate-20261128/mirror-final.log)

## Build and fresh install

The canonical checkout was based on `dd863cf`. The builder received an isolated
snapshot of exactly 107 allowlisted working files, with identical source bytes
and executable bits. Its source revision is the synthetic detached commit
`c7a7bf56ce444bfec28169e9d3c94de7414dcc24` in that separate snapshot.
The active repository's branch and index did not change. A bounded credential
signature scan and configuration field check passed. Two inherited runtime
files still carry an account-name path. Keep the preview private.

The archive contains 108 payload files plus the release manifest. The archive
hash, extracted manifest and newly installed bytes were all checked. The first
destination was refused because `/workspace` contains a Git root. Installation
then passed in a fresh private directory outside Git. The archive contains
application code and instructions. Model files, the native runtime and
operator data are external.
[Download the preview](/workspace/transfers/chloq-alpha-software-candidate-20261128/build/chloq-local-preview.tar.gz) ·
[Build receipt](/workspace/transfers/chloq-alpha-software-candidate-20261128/build/build-receipt.json) ·
[Source provenance](/workspace/transfers/chloq-alpha-software-candidate-20261128/source-provenance.json) ·
[Install receipt](/workspace/transfers/chloq-alpha-software-candidate-20261128/install-receipt.json)

The installed app passed five checks in Chromium and through a restart. Sandbox
left the draft alone and issued no worker call. Chat refused a preview response
and retained its draft. A real Local only greeting worked with Sandbox open.
This used the deterministic greeting rule. A fictional external note survived
restart, private mode refused its project, and both owned app processes exited
cleanly.
[Installed smoke results](/workspace/transfers/chloq-alpha-software-candidate-20261128/installed-smoke.json) ·
[Chromium screenshot](/workspace/transfers/chloq-alpha-software-candidate-20261128/installed-preview.png)

## Real local inference from the installed package

The same package ran its live HTTP planner, validator and worker with a pinned
SmolLM3 3B model and external llama.cpp build. The Linux containers had a four-CPU
quota, 8 GiB memory, no swap and no external network. A test-only temperature
fixture reported 45°C. The runtime and model integrity checks, owned-process
cleanup and capacity ledger stayed in use. The container timing and synthetic
temperature do not establish physical laptop acceptance.

| Fictional request | Exact result | Elapsed |
| --- | --- | ---: |
| Return a supplied code | Returned `7641` as requested | 28.50 s |
| Correct the second digit using the prior exchange | Returned `7691`, expected `7941` | 15.01 s |
| Count the remaining cartons and return one integer | Returned `40` after a three-task plan | 36.67 s |
| Return exactly Unknown when a date is absent | Said the date was “recorded as Unknown” after a four-task plan | 32.80 s |

Two of four complete answers met the exact requested contract. The first
diagnostic only executed single-task plans and stopped on an immediate busy
sample after the hot-control request. It preserved all partial records. The
follow-up executed both remaining plans in issued dependency order with
unchanged cases and grading. It observed quiescence within a bounded wait,
zero held RAM reservations, zero credential reads and zero outbound attempts.
The 86°C control refused before inference. Both diagnostic containers were
removed and no kernel OOM was reported. The elapsed times are cloud
observations for this workload and package.
[Single-task run](/workspace/transfers/chloq-alpha-software-candidate-20261128/native-smoke/state/result.json) ·
[Dependency and final answer run](/workspace/transfers/chloq-alpha-software-candidate-20261128/native-split-followup/state/result.json) ·
[Cleanup receipt](/workspace/transfers/chloq-alpha-software-candidate-20261128/native-split-followup/container-final.json)

## Release decision

Keep this as a private Linux software preview. The fresh install, browser use
and basic restart are reproducible. The useful-answer gate still needs work.
The installed smoke gives two concrete follow-ups from the feature queue:
compare intact and decomposed answers on fresh corrections and missing-data
requests, and measure whether extra workers earn the added latency. Native
target safety, Windows support and broader data recovery remain separate gates.
