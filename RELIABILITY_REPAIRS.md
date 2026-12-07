# CHLOQ 3.0 reliability repair pass

Historical repair report. Its 90°C, memory and validator descriptions are not
the current contract. Start with [current context](docs/CONTEXT_CURRENT.md) and
[architecture](ARCHITECTURE.md); retain this report as dated provenance.

The canonical backend and frontend are repaired together. Historical CHloq 2.0
and old root runtime modules retain their provenance; active test entrypoints
now import the canonical backend.

## Changes

- One backend queue covers local decomposition, validation, inference, fallback,
  tier switching, and idle cleanup. The queue rejects work above 16 pending calls.
- Request reservations remain held until completion, failure, or timeout.
  Aborted requests stop their owned runtime before the next request is admitted.
- Idle cleanup cannot overlap active or queued inference. Launchers verify
  executable and model ownership before terminating a saved PID.
- Physical RAM admission no longer adds logical free zram. Temperature must be
  measured and below the configured 90°C default. Runtime polling every two
  seconds aborts on unsafe temperature or less than 900 MB available RAM.
- Routing is stateless across tasks. Hard limits apply immediately. Explicit
  9B escalation can pass the complexity policy but still requires hardware fit;
  high-complexity 9B requests do not silently downgrade to a small model.
- Workers preserve planner selection. Execution rejects unknown models and
  non-opted-in 9B, malformed payloads, and unsupported local image requests.
- Image fallback never substitutes a text-only adapter. Gemini and NVIDIA
  requests have deadlines; empty answers fail rather than appearing successful.
- Cloud-to-local fallback can start a model and reports successful local work
  accurately. API responses expose executed_hub; logs record the actual executor.
- Failed frontend tasks stay failed, their dependents are blocked, and incomplete
  responses are explicitly marked. Invented successful placeholder text is gone.
- Validation rejects nonfinite/nonnumeric scores and malformed dependencies;
  malformed model validator responses fall back to structural checks.
- Web search tries instant answers after HTML failures. Missing results do not
  invite invented current facts. Unrelated same-unit quantities are no longer
  declared resolved contradictions.
- Credential files migrate to random-key encryption with private permissions
  and atomic writes. Missing master.key blocks access without overwriting keys.enc.
- README and UI now distinguish heuristic routing scores from RAM reservations,
  and describe the actual Node HTTP / llama.cpp runtime.

## Verification

The regression suite imports production modules and executes the real frontend
controller with simulated DOM/network responses. An isolated child HTTP server
uses simulated model/provider responses without consuming cloud quota or
starting real local weights. Tests cover reservations during pending inference,
concurrent callers, timeout recovery, empty responses, idle cancellation, queue
limits, thermal/RAM gates, validation, 9B policy, web retry, dependency failures,
image capability, provider fallback, keystore migration, and stale PID ownership.

Run npm test in the root and the versioned CHLOQ 3.0 snapshot. These tests establish
the exercised control-flow contracts; they do not benchmark every GGUF model,
prove answer accuracy, or guarantee operating-system stability under all workloads.

## Remaining boundaries

Live startup and measured metrics were verified on this laptop. At verification,
only about 1.7 GB physical RAM was available, so real model loading was blocked
by admission checks. The existing legacy credential envelope could not authenticate
with the current machine seed; its original file remains unchanged. A live cloud
inference could not be verified. Decryption failures now fail closed rather than
allowing a key-save operation to overwrite an unreadable credential store.

The queue is scoped to one CHLOQ backend process. The default loopback deployment
is a single-user prototype, not an authenticated public service. Resource budgets
are estimates and polling checks, not cgroup limits. Larger tiers may remain
unavailable on this laptop. Laya is an uncalibrated shadow heuristic. Persistent
session memory and Obsidian promotion remain planned. The later private-execution
boundary is documented separately in PRIVACY_BOUNDARY.md; encrypted private-file
storage and PIN locking are still unimplemented.
