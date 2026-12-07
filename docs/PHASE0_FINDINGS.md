# Phase 0 — ongoing findings, October 2, 2026

Scope: existing models only, benign local probes, no paid cloud, training or
extra model downloads. Preserve v3.0.1; no release/push performed.

## Current acceptance summary — 05:46 UTC

The entries below are chronological observations. Earlier statements such as
"generation speeds unmeasured" describe that earlier probe, not current status.
Phase 0 is **partially measured, not fully accepted**:

- Existing 1B checksum verified; tiny cold-start-inclusive/warm request timings
  and runtime prompt/generation counters recorded. Isolated model load time and
  representative long-answer speed calibration remain unmeasured.
- Physical available memory and unchanged admission budgets recorded. Larger
  registered models were not forced through insufficient memory admission.
- Deterministic and intact-passthrough structural comparisons pass 20/20;
  small-model planner and comparable answer-quality baseline remain unmeasured.
- Benign network/filesystem/process isolation and delegated cgroup probes have
  evidence, including zero-swap memory enforcement and scoped timeout cleanup.
  Dedicated production dependencies, worker launcher and SELinux audit remain
  incomplete; numerical workers stay disabled.
- Installed-runtime deadline termination, ledger release and subsequent reload
  have live evidence. Cheap disconnect cancellation and slot reuse remain
  unverified. Prompt logging flags were inspected and slots disabled; broader
  stderr/crash-log/privacy audit is incomplete.
- Latest full suite: 79 Node tests plus contracts pass. This is correctness
  regression coverage, not full architecture acceptance or model capability.

Antigravity CLI assistance is now authorized by Rick. A sandboxed plan-mode
read-only review was launched with a 180-second timeout from a separate
temporary directory, focused on cancellation/ownership, reservations and log
leaks. Its static review returned; confirmed query-log and equals-form logging
option issues were repaired and regression-tested. Cancellation suggestions
remain hypotheses until tested on the installed runtime. Do not launch
duplicate reviews while the existing agy process is active.

Regression result after the scoped safety/correctness fixes: 39 Node subtests
passed, plus existing contract checks; git diff --check passed.

## Observed this run

- Host: Fedora, SELinux enforcing; bwrap, unshare and systemd-run installed.
- MemAvailable: approximately 2345-2361 MB at initial probes. Verified 1B
  SHA-256 matches registry. Cold admission needs 2500 MB, so inference deferred.
  Other tiers require higher budgets; no model was forced through admission.
- A benign bwrap process with --unshare-all, read-only /usr, private /tmp,
  cleared environment and private /proc reported a root containing only
  bin/dev/lib/lib64/proc/tmp/usr. TCP connect to 1.1.1.1:443 returned errno 101
  (network unreachable). This proves this specific probe, not full tool isolation.
- systemd-run --user with MemoryMax=128M, TasksMax=16, RuntimeMaxSec=5
  completed a benign Python probe, reported 3.6 MB peak memory and success.
  Delegated scope feasibility passed; deliberate memory-limit enforcement and
  filesystem write/orphan tests remain pending.
- System Python lacks numpy, scipy, sympy and pint. NumPy-under-isolation
  proof is incomplete. Do not enable numerical tools on this evidence.
- Static inspection found query text in web-search stdout and unlimited
  inherited core-dump limits. Query-content log lines removed; owned model
  launcher now sets ulimit -c 0. Broader stderr/crash-log audit remains pending.
- Removed failed 1B text_cleanup assignment as an explicit legacy correctness
  fix, exempt from admission-equivalence rollback tests. Other roles remain
  experimental. Regression assertions cover both preference and registry roles.

## Remaining fixed questions

Forced-timeout probe: delegated service with 128 MB memory, zero swap, 16 tasks,
RuntimeMaxSec=1, TimeoutStopSec=1 and KillMode=control-group ran a benign parent
and forked child sleeping 30 seconds in the repaired bwrap configuration.
Service timed out after 1.105 s (SIGTERM), peak 4.5 MB and zero swap. A host
lookup for the unique Python argv marker found no survivor. This named scope's
timeout cleanup passed, not an arbitrary process-kill guarantee.

Journal inspection also showed systemd records the service command line. Future
workers must receive input via bounded stdin, not prompt/URL command arguments;
quiet application logs alone cannot prevent a command-line journal leak. Only
fixed synthetic payloads were used in these probes. Numerical workers remain
disabled pending dedicated dependencies, SELinux-denial audit and safe launcher.

Filesystem repair probe added bwrap --remount-ro / without removing network,
process or cgroup limits. /usr and namespace-root writes both denied errno 30;
private /tmp write succeeded; outbound connect still failed errno 101. Runtime
35 ms, peak 4.8 MB, zero swap. This resolves the preceding root write-policy
failure for this configuration, not every possible filesystem escape.

Benign orphan probe in the same limits forked a child sleeping 30 seconds while
its parent exited immediately. Service finished in 41 ms; a host process lookup
for the unique Python argv marker returned none. This specific parent-exit
cleanup passed. Forced timeout/cancellation cleanup, SELinux-denial inspection,
dedicated dependencies and reusable worker implementation remain unfinished.

Filesystem probe under delegated 128 MB memory/zero swap, 16 tasks and five
seconds found /usr write denied (errno 30), but /outside-probe was writable in
bwrap's ephemeral namespace root. Both corresponding host paths were absent
afterward, so no host/project write escaped. Nevertheless the intended worker
policy is writable /tmp only: this configuration fails that policy. The affected
filesystem experiment halted, numerical workers stay disabled. A future benign
probe must explicitly remount the namespace root read-only and separately prove
that private /tmp remains writable; do not conflate isolation with write policy.

Delegated-cgroup alternative tested with MemoryMax=512M, TasksMax=16,
RuntimeMaxSec=10 and LimitCPU=5 wrapping the same unshared bwrap sandbox.
Read-only lab site-packages mount imported NumPy 2.5.3; dot([1,2],[3,4])=11.
Root exposed only bin/deps/dev/lib/lib64/proc/tmp/usr; outbound connect returned
errno 101. Service finished in 130 ms, reported 17.2 MB peak and zero swap.
This validates the benign import/network probe, not complete worker security.

Memory-limit enforcement probe: a 100 MB bytearray under MemoryMax=64M survived
by using 40.1 MB swap. MemoryMax alone therefore does not bound total footprint.
Repeating the bounded service with MemorySwapMax=0 caused the intended scoped
cgroup oom-kill at 64 MB, zero swap, after 73 ms. That experiment stopped there;
this was not host-wide exhaustion. Future tool workers require an explicit swap
cap as well as memory, task and time limits. Filesystem write denial, orphan
cleanup and dedicated CHLOQ dependency environment still need proof.

Additional benign NumPy sandbox probe: attempted read-only mounting only the
existing lab site-packages at /deps (no lab data/model files), private root/tmp,
unshared network/process namespaces, single BLAS thread, 512 MB address-space
limit, five CPU seconds and RLIMIT_NPROC=16. bwrap exited before Python with
"Creating new namespace failed: Resource temporarily unavailable". NumPy did
not execute. This combination is not validated; no limits were removed to
force a pass. RLIMIT_NPROC can count the host user's existing processes rather
than only this worker; a delegated cgroup alternative still needs proof.
Numerical subprocess tools remain disabled.

Runtime ownership now requires saved PID, process start time and boot identity,
in addition to executable/model checks. Legacy PID-only records fail closed;
they are not permission to terminate an existing process. Launcher and private
HTTP fixtures were updated; full suite passes 40 Node tests plus contracts.
No live cancellation claim follows from these ownership tests. Available RAM
at this wake-up was about 2213 MB, below the 2500 MB 1B cold admission budget.

1. Capture admissible models' cold/warm load, prompt-eval and generation timing;
   preserve actual runtime outputs and record missing counters as unknown.
2. Compare deterministic parsing, a small planner and intact passthrough. Do not
   interpret generation speed as semantic capability.
3. Complete isolated NumPy, filesystem, process-group and memory-cap tests with
   benign workloads. Keep unavailable tool families disabled.
4. Test installed llama.cpp client-disconnect cancellation and slot reuse;
   owned-runtime termination/reload fallback must include PID start-time checks.
5. Audit all existing log paths without printing secrets; distinguish content
   leaks from metrics. Private requests persist nothing.

Stop affected experiments on safety failures; host-wide memory exhaustion,
thermal limit or uncontrolled/unowned workload risk halts the whole workload.
Do not weaken protections to obtain benchmark results. Each later automation
run should update findings with measured evidence, not assume checks passed.
## Admitted 1B smoke repeat — 2026-10-02 01:10 UTC

The existing micro_smoke harness reverified the pinned SHA-256 before inference.
Preflight admitted the 1B at 2575 MB physical available RAM against its unchanged
2500 MB cold budget; thermal admission passed. No cloud or search was used.
Fixed prompts, temperature zero and max_tokens=32 produced:

| Check | Output | Exact match | End-to-end milliseconds |
| --- | --- | --- | --- |
| Uppercase hello | HELLO | yes | 4382 |
| Days in a week | 7 | yes | 1259 |
| Correct recieve | receiving | no | 1311 |

The first request includes cold startup; later requests use the warm runtime.
These are total harness request times, not isolated load or token-speed counters.
Available RAM was 2665 MB before the first request and 2060 MB afterward;
temperature rose from 65.9 C to 79.4 C. Later readings were 72–77 C.
This is tiny coverage, not specialist promotion or a representative benchmark.
The spelling failure reproduces the reason for withdrawing text_cleanup.
No further inference was launched this run. After the harness exited, its recorded
runtime PID no longer existed when checked; no unrelated process was terminated.
Cold load breakdown, generation speeds and live cancellation remain unmeasured.

## Registered-model admission snapshot — 2026-10-02 01:41:22 UTC

Fresh physical available RAM: 2594 MB; temperature: 61.1 C; hardware admission
passed. All six registered files are ready, but file readiness is not admission.
Existing unchanged cold-start budgets produced:

| Tier | Required available MB | Memory admitted |
| --- | --- | --- |
| 1B | 2500 | yes |
| 3B | 4000 | no |
| 4B | 5100 | no |
| 7B | 6800 | no |
| 8B | 7700 | no |
| 9B | 7300 | no |

No model was started for this snapshot. Bounded swap contribution was zero.
This is a point-in-time admission result, not measured model RSS, a capability
ranking or permission to skip fresh admission on a later request. Larger-model
performance measurements remain blocked by current physical available memory.

## Structural planner comparison — 2026-10-02 02:32 UTC

scripts/planner_slice_benchmark.mjs reproduces 20 fixed synthetic prompts:
18 completely recognized unit/kinetic-energy/power requests and two intact
fallbacks. All 20 preserved their original purpose and validated structurally.
It records separate parser and passthrough timing per request. No LLM, cloud,
search or model tokens are used. The small-model planner and existing-router
answer-quality/latency baseline remain unmeasured; this is not their substitute.
The separate 20-case tools-only execution suite also passed all 20 on repeat.
Canonical backend, frontend, docs and scripts matched the version snapshot
before this findings update. These checks do not promote any model specialist.

## Runtime-reported counters — 2026-10-02 03:31 UTC

The checksum-verifying micro harness ran after fresh 2632 MB admission against
the unchanged 2500 MB requirement. Full synthetic outputs and before/after
hardware readings are preserved in phase0-micro-20261002-0331.json.

| Check | End-to-end ms | Prompt tokens/s | Generation tokens/s | Match |
| --- | --- | --- | --- | --- |
| uppercase | 3878 | 142.468 | 26.920 | yes |
| days in week | 1268 | 112.700 | 29.806 | yes |
| spelling | 1306 | 121.058 | 32.697 | no |

Counters are reported by the installed runtime, not independently audited.
The tiny generation lengths (2–3 predicted tokens) are inadequate to calibrate
long-answer deadlines or specialist quality. First-request time includes cold
startup; isolated load time remains unknown. Observed temperature reached
76.6 C, and available RAM after requests was 2023–2037 MB, above OS reserve.
The recorded runtime PID had exited after the harness finished. No cancellation
or slot-reuse conclusion follows from that exit. No cloud or search occurred.

Installed runtime help inspection at 03:43 UTC confirms --log-disable,
--log-prompts-dir, --slot-save-path, --timeout, --metrics and --no-slots are
recognized. Metrics default disabled; slot monitoring defaults enabled; server
read/write timeout defaults to 3600 seconds. This is help-text evidence only:
it does not prove disconnect cancellation, slot reuse, metric accuracy or absence
of prompt exposure. Existing client deadlines and verified-owned-runtime failure
termination remain required; no safety limit was weakened or model launched.

## Live deadline termination fallback — 2026-10-02 04:18 UTC

Fresh hardware/model admission passed and the pinned 1B SHA-256 was verified.
Direct local runtime under the private boundary produced HELLO for a fixed
eight-token-cap warmup. A subsequent fixed integer-list prompt, max_tokens=256,
used a 50 ms inference deadline to exercise failure cleanup.
The promise rejected with the expected deadline error after 1872 ms total,
including fresh safety checks and verified-owned-runtime shutdown, not a claim
of 50 ms end-to-end latency. After a 500 ms observation wait, its recorded PID
59724 no longer existed and the capacity ledger held zero MB.
No unrelated process was terminated; no cloud/search path was used.
This verifies the installed runtime's owned-termination fallback and reservation
release. It does not prove cheap client-disconnect cancellation, live slot reuse,
or reload cost; the resident model was unloaded. Those measurements remain open.
