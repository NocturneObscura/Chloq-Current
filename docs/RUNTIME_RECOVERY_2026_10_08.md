# Native runtime recovery protocol

The installed static runtime identity remains held after the historical native
load crash. A replacement filename does not clear that hold. No production
runtime, model weights, admission floor or privacy policy is changed here.

## Pinned diagnostic alternative

Official ggml-org release b11200, commit
81bc6b83f827df746eb129235488d325c49cae52:
https://github.com/ggml-org/llama.cpp/releases/tag/b11200

CPU archive llama-b11200-bin-ubuntu-x64.tar.gz:17402021bytes,
SHA256 d6fbb47c57ce3495ca246b21010e1c46223f3f501b8465cd0b47139888b9f1fe.
Release API metadata was refreshed and downloaded archive verified. MIT license
retained. Extracted bundle fingerprint hashes sorted filenames, regular-file
sizes/hashes and internal relative symlink targets; extra or changed files fail.
The runtime and shared libraries are outside Git in the explicitly experimental
cache directory. Original static binary is untouched.

Isolated model-free version/help checks passed with no network, read-only
filesystem, private process namespace,128MiB cgroup cap and zero cgroup swap.
Version:0.5.0-dev/build11200/81bc6b83f, GNU11.4.0. The installed static build used
Clang22.1.8. This packaging difference is a hypothesis, not a diagnosed cause.

## First load probe, frozen before execution

Only --check/--run QWEN17 --cap=1024 --case=1 --runtime=official-b11200 is
permitted. Existing arithmetic fixture,128output tokens,512context,2threads,
seed17 and recorded Qwen non-thinking sampler. Require2180MiB physical available,
quiet profile,900MiB reserve plus256MiB early-stop margin,85C abort,180s
suspend-inclusive total budget, sole ledger, no competing model job, cgroup
memory1024MiB/high960MiB/swap0 and existing bwrap isolation. Verify runtime bundle
again after model checksum and before launch. Collect bounded public fixture
logs, actual load/prefill/decode counters and cgroup diagnostics.

Any crash, nonzero native exit, unavailable safety observations or safety breach
halts this arm. Passing one arithmetic probe is compatibility evidence only;
it does not clear the old binary, establish reasoning quality or promote the
replacement. Broader probes require a separately recorded bounded protocol.

First probe completed safely and produced the correct224.40 final bill:
20138ms whole trial,2755.14ms/55prompt tokens and5560.98ms/66slot decode tokens,
reported slot rates19.96/11.69tokens/s. Sampled physical low2409.65MiB,
maximum42.25C, zero diagnostic errors. Systemd reported960.6MiB cgroup peak;
this is not process RSS and checksum preparation warmed the model file cache.
LoadMs parser field is unavailable; the runtime's model-loading/model-loaded
log timestamps span approximately8.15s, a different observation.

Repeatability gate, frozen after first compatibility probe: at most three further
identical serial probes, each in a new owned cgroup/process. Stop on any safety
failure or unsuccessful execution; manually review arithmetic correctness.
Require all four complete/correct with no safety breach before opening a
separately frozen diverse developmental pilot. Repeated one-case success is not
a crash-rate guarantee or broad quality evidence.

All four arithmetic probes completed correctly with no safety or diagnostic
error. Whole-trial times20138,15432,13414,15869ms (median15650.5ms), slot decode
rates11.69,11.77,11.69,9.76tokens/s. Physical low2067.66MiB, thermal max47.5C.
Public outputs, logs, provenance and scope extrema are archived in
evidence/runtime-recovery-2026-10-08.json. Raw-stream hashes are recorded;
archive summaries are not the original complete diagnostic streams.
No cold-cache, reliability or old-crash root-cause conclusion is justified.

Source251/mirror217 node tests plus prerequisite contracts passed before these
repeat probes; changed files are byte-mirrored before checkpoint. Claude reviewed
the scoped project findings and emphasized small-sample reliability limits,
crash containment and loaded-library provenance. Its generic crash-retry advice
was explicitly rejected: a safety crash stops the arm, not an automatic retry.
Real crash/hang and model-backed orchestration tests remain acceptance gaps.

## Loaded provenance and bounded developmental pilot

One supplemental provenance probe initially read only a short proc/maps prefix.
That observation is incomplete and is not accepted as full mapped-file evidence.
The reader now loops to EOF under262144bytes, with a short-read/tail regression.
The subsequent complete-read probe correctly answered the same arithmetic
fixture and verified16mapped runtime files against pinned paths and file inodes,
including libggml-cpu-haswell.so; zero diagnostic errors or safety stops.
System libraries are not included in this bundle qualification. No raw memory
contents or arbitrary/unowned processes are read. A PID/cgroup mismatch, deleted
or unexpected library fails closed. Missing provenance blocks completion.

Three owned dummy signal tests(SEGV,ABRT,KILL) plus an owner-loss/stopped-child
hang test pass with no surviving owned child. Core dumps are disabled for signal
fixtures. These test supervision components, not real model crash recovery or
the entire orchestration path.

The download attempt ended after7442866bytes before verification. Owned partial
removed, originals preserved, empty candidate directory retained. Root cause
was not recorded by the old generic error field; new sanitized diagnostics
separate network, response metadata, integrity, deadline and host-safety errors.
One later bounded1MiB range request to the same pinned public artifact returned
HTTP206 and1048576bytes in8.926s (117477bytes/s). Discarded via/dev/null, no
model accepted or stored. This checks bounded range accessibility only; it does
not diagnose the earlier failed transfer or establish full-file throughput.

Freeze next pilot before execution: cases2,7,15,16,24,28,35,39,42,48, in that
order, one per category from tests/fixtures/laptop-reasoning-cases.mjs. Exact
existing prompts/rubrics, publisher non-thinking Qwen1.7 sampler, seed17,
512context,128output cap,2threads,1024MiB/swap0 cgroup, same physical/thermal/
whole-budget gates. --runtime=official-b11200-pilot admits ONLY these cases.
Each load is counted; any crash, observation failure or inadmissibility stops
without retry. Capped/wrong safe outputs remain quality failures, not runtime
crashes. Manually review against frozen rubrics; no prompt edits or reruns.
Require at least8/10 adequate and zero invented precise underspecified outputs
before considering a larger screen. This is a developmental screen, not fresh
holdout acceptance, proof of a packaging fix, or a production promotion.

## Current infrastructure evidence

The frozen pilot executed10/10 safely, but failed its8/10adequate gate:
2adequate,2partial,4failed,2capped/incomplete under assistant unblinded review.
The underspecified rectangle response invented an answer to a different question
and miscalculated even that claimed minimum. Arithmetic mean, dependency cycle
and Bayes answers failed. No larger screen or production promotion is justified.
Whole-trial median12847ms; measured slot decode11.21..11.99tokens/s. Sampled
physical low2315.27MiB and thermal max49.625C; zero reported safety or diagnostic
errors. These are seen developmental fixtures, warm-cache observations, not a
fresh holdout or a128-token sustained-throughput benchmark. Raw-hash/public
answers/rubrics/settings/provenance/counters are archived in
evidence/runtime-recovery-pilot-2026-10-08.json; full streams are not reproduced.
Owned cgroups and model processes were absent after the pilot.

The production launch script now rejects the known crashed binary identity and
the diagnostic-only replacement before writes, stopping another runtime, or
native launch. This negative hold does not certify other binaries or authorize
promotion, and does not retroactively diagnose the historical crash. There was
no resident model at inspection; arbitrary third-party runtimes are untouched.

Final full source suite267/mirror233 node tests and prerequisite contracts pass.
The launcher fixtures were updated to include their new provenance dependency.
One source validator-fallback assertion failed during a concurrent-suite run,
then passed standalone and in the complete source rerun with no competing suite.
That intermittent test failure is not diagnosed or declared fixed. Production
safety checks/assertions were not weakened. Existing source/mirror test-content
differences were preserved. Pilot raw hash and all10provenance/safety records
were independently rechecked against the archived summaries. Model checksums
were enforced by the runner; the pilot controller archive does not retain the
separate checksum-phase rows. Infrastructure acceptance remains incomplete.

Fresh loopback one-minute check:8fixed requests passed, no blocked outcomes,
sampled physical minimum2787.62MiB, maximum44.25C, server peak RSS75.71MiB.
Five successful tool responses had74..325ms latency. Three expected invalid/
unsupported requests were rejected correctly. These are deterministic execution
contracts, not intrinsic reasoning acceptance.
