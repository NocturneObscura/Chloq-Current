# Owned live-soak recovery — 2026-10-11

Scope: fixed public deterministic tool HTTP checks on an owned ephemeral
loopback server with a fresh empty credential directory. No model/cloud/search,
private input, production rollout, Laya-Lab modification or weakened admission.

## Diagnosis and repair

Read-only Codex review identified cleanup resolving immediately after SIGKILL
without confirmed exit, a separate check descendant surviving a runner stop,
and a round receiving90s even near overall expiry. The nearly-expired budget
was independently reproduced:1ms remaining still produced90000ms timeout; its
regression failed against the original runner. The cleanup/descendant hazards
were source findings, not actual host orphan incidents.

Fixed checks now run asynchronously in-process; no runner/check child remains.
Each round inherits at most90s and the remaining study time; per-request fetch
and bounded64KiB response-body reads share cancellation. Individual requests
stay at most10s and round budgets are suspend-inclusive. A separate study window
uses monotonic and kernel uptime, fails closed on unavailable/regressing clocks,
and is bounded1..50minutes; it does not change the180s inference/request ceiling.

The sole server child uses setpriv parent-deathKILL followed by an expected-parent
check before exec. TERM/KILL cleanup verifies PID/start/boot identity and waits
for actual exit. Unconfirmed stop retains its fresh owned directory, writes only
public recovery metadata there with exclusive600mode, and exits after a bounded
stdout flush so the kernel parent-death guard halts the child. No broad PID/group
kill or unrelated application stop is used. Normal window expiry is not a safety
abort/timer-race failure. Existing900MiB physical and85C safeguards remain.

## Verification so far

- New helper contract tests initially had missing-module failures; these are not
  claimed as reproductions of the old cleanup behavior.
- Helper tests cover unconfirmed signal/exit, identity mismatch, actual TERM/KILL
  settlement, inherited1ms budget, suspend/clock failure, normal expiry versus
  external abort, loopback-only fixed requests and stalled response-body abort.
- Actual guarded-server lifecycle tests pass4/4: TERM, parentSIGKILL,
  synthetic identity observation failure, and2MiB stdout backpressure with the
  public recovery record preserved. An unrelated owned control process survives.
  Synthetic fixture directories are removed only after owned children stop.
- Source308/308 and mirror274/274 full tests pass,0failures/skips/cancellations,
  including their configured contracts/docs checks. Explicit source/mirror
  docs:check and git diff --check pass. Inventories intentionally differ.
- Initial1minute live smoke passed8/8requests,0blocked/failed,79..339ms successful
  tool latency,238samples,server peak sampledRSS72.336MiB,physical minimum
  5016.176MiB,temperature maximum36.75C,safety=null,cleanupConfirmed=true.
  This preceded the final timer/backpressure refinements; a longer final-code
  run is required below. No model-reasoning acceptance follows.

## Frozen final-code30minute soak

Command: node scripts/candidate_live_soak.mjs 30.
One owned source server; the unchanged8fixed public cases once per round,
roughly60s between rounds. No native/model/download/heavy-suite overlap.
Require at least25complete rounds, every fixed request passing, no safety or
observation failure, and confirmed server cleanup. Record actual rounds/requests,
latency, sampled physical lows,serverRSS,temperature,PSI/paging and clock scope.
Stop for safety/ownership uncertainty; no retry or loosening. Low-duty repeated
tools are not representative sustained inference or diverse50-model quality.

Results must be appended after execution. Full laptop acceptance remains open:
The previous30minute run's final evidence is unavailable after a session/host
state discontinuity. Only14rounds/112tool checks were observed before that gap;
no final summary or cleanup confirmation was recovered. This is not a passed
30minute soak, and the cause of the missing temporary evidence is unconfirmed.
intrinsic reasoning candidate quality, planner intent, model-backed hybrid
end-to-end and representative native memory/recovery are not certified here.
The existing pending canonical documentation gate is preserved outside this
scoped checkpoint; these checks are not a clean-clone release certificate.

## Fresh final-code run,13:03–13:34UTC

The separately restarted full30minute window passed30rounds/240requests with
zero failures/blocked requests, no safety stop, and confirmed owned-server
cleanup. Whole round-loop elapsed1799450ms excludes short startup. Successful
tool latency69..240ms, mean of equal-size round means95.93ms. Sampled7180points:
server peakRSS72.117MiB, physical available minimum4531.309MiB, maximum43.75C.
These are low-duty fixed tool checks, not representative native-model memory or
reasoning throughput. The old interrupted study remains incomplete.

[Fresh durable record](evidence/live-soak-final-2026-10-11.jsonl), SHA256
69675d99a2cdf4a4cc82136a605006d5098ef6d8b92c83aa4d2f3432caa9fc22.
Source/mirror records match. No inference or heavy suite overlapped this run;
the next native compatibility probe began only after confirmed cleanup.
