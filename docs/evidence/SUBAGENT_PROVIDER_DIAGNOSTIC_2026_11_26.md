# Real local + Codex subagent provider diagnostic — 2026-11-26

The user-requested diagnostic was executed: actual SmolLM3-3B/llama.cpp handled
local work and a live Codex subagent answered the online lane. CHLOQ's existing
HTTP planning, task commitments, cloud permission and completion paths remained
in use. This is not a Gemini/Claude API compatibility, service reliability,
pricing or model-latency qualification. Scheduling/tool overhead is included.

## Actual results

Initial run `subagent-provider-6d60f358`:
- Local exact-marker worker completed and returned MAPLE-63 using the real model.
- Automatic balanced planning produced a local extraction task (reported
  complexity30, Smol3B) and cloud induction task (reported complexity70).
  Both executed, local output reached the cloud handoff, and the final selector
  combined their outputs. The subagent returned CEDAR-42 and a correct induction
  argument. The local worker also overanswered the proof; duplication remains a
  quality/efficiency limitation, not a demonstrated routing advantage.
- Explicit cloud and fresh retry were rejected with INTERACTION_TASK_MISMATCH.
  Root cause was the diagnostic client coercing issued needs_web:null to false.
  The app correctly enforced its commitment; this was a harness defect.

The original failed outputs and executed harness were preserved. The minimal
repair forwards issued null exactly. Targeted replay
`subagent-provider-recovery-368992ab` completed the explicit cloud induction
proof and exact retry answer323. Only failed lanes/controls were replayed, not
used to rescore an old model-quality result. The proof uses base n=1, hypothesis
S(k)=k² and next term2k+1, yielding(k+1)²; root reviewed that mathematics. No
independent human grading or broad reasoning benchmark is claimed.

Both runs passed cloud-denied/private preflight refusals before relay or
credential resolution, cancellation tombstones, deliberate late-response fault
injection with no acceptance, and fresh-request handling. The late injected
string is a test fault, not a model answer. The provider generated the real
positive responses and skipped the cancellation case.

## Boundaries and provenance

No-network containers used read-only pinned installed app/model/runtime, actual
four-CPU quota/8GiB/no-swap, UID1000, capability drop and bounded PIDs. Temperature
45C and seed17 were explicit diagnostic overlays; production runtime holds,
900MiB floor and85C limits were not changed or qualified by fake telemetry.

The adapter intercepts only the fixed provider transport after unchanged app
permission/private guards. It accepts a known public dummy credential, never
spools headers/keys, and binds public request/answer to fresh UUID+SHA, bounded
sizes and original cancellation signal plus90s adapter cap. Atomic private files
and closed markers prevent stale replies from satisfying another request. This
is a trusted-account diagnostic, not protection against a malicious owning user.
Responses are honestly labeled codex-subagent-diagnostic. External network
attempts were zero; cloud credential-resolution counters refer only to isolated
empty fixture stores, not real user keys.

Both diagnostic containers exited0 without OOM and were confirmed stopped/removed by
owned identity. An absent temporary install after environment restart was restored
using the actual pinned installer; models and original failures were preserved.
No production source, model weights or defaults were changed. No deployment/push.

Raw protocol, hashes, actual native/relay requests, sanitized provider receipts,
first failed run and replay remain under
`/workspace/transfers/chloq-subagent-provider-20261123/`. Runtime bearer files and
private stores are deliberately not copied into source evidence. Prior core
checks1238canonical/1211mirror are historical checkpoint results; no full-suite
rerun is implied for this diagnostic-only harness fix. Alpha remains NO-GO.
