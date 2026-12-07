# CHLOQ architecture intent

Current code-linked infrastructure is documented in [ARCHITECTURE.md](ARCHITECTURE.md),
[SECURITY.md](SECURITY.md) and [WORKFLOW.md](WORKFLOW.md). This file preserves
earlier intent/recovery observations; its hardware readings are not current telemetry.

## Evidence and authority

Rick directly clarified in this Codex conversation: "by orchestrator not server
based i meant to keep most things local ,as thats our whole thing". This settles
local versus remote placement, not whether a local process stays running.
Claude is a co-council reviewer via messages relayed by Rick. His historical notes
are provisional and do not replace raw archives or repository evidence. Complete
archive coverage is not established by this document.

## Settled direction

- Local-first orchestration. A Node HTTP backend on Rick's PC is compatible;
  remote orchestration is not the intended design.
- Bind only to 127.0.0.1. Validate Host, Origin and browser fetch-site metadata.
  These boundaries are not authentication against other processes on the PC.
- Cloud is fallback or deliberate escalation, not evidence that local-first
  execution has been achieved. Sending prompt content to providers remains a
  privacy consideration; the application-level local-only boundary is now
  implemented as described in PRIVACY_BOUNDARY.md. It is not an OS sandbox.
- Preserve old variants, encrypted credentials and historical evidence.
- Engineering decisions may be made within this direction. Changes to purpose,
  privacy boundaries, hardware spending or substantial scope require Rick.

## Verified implementation versus intended work

| Area | Current code evidence | Decision / remaining work |
| --- | --- | --- |
| Placement | backend/server.js and backend/localAccess.js | Local backend; remote binding refused |
| Lifecycle | backend/localRuntime.js and backend/localScheduler.js | Long-running backend, model idle cleanup; launch-on-demand remains open pending cold-start measurements |
| Concurrency | backend/parallelPlanner.js and backend/capacityLedger.js | Cloud lanes may fan out; local inference serialized. Ledger performs synchronous in-process reserve/release, not hardware-score parallel admission or cross-process locking |
| Formula | backend/hardwareVector.js and backend/executionOrchestrator.js | Hardware-only 0–1000 headroom heuristic now implemented; complexity is separate. See FORMULA.md. Historical cross-coupling design and real calibration remain unverified |
| Decomposer / validator | backend/taskDecomposer.js and backend/decompositionValidator.js | Both call the 3B tier; comments mentioning a 2B Ollama decomposer are obsolete |
| Researcher | backend/server.js and backend/webSearch.js | Web augmentation exists; extraction-only behavior and fidelity are not established. Retrieved snippets are labeled untrusted, which is not a complete injection defense |
| Models | backend/models.json | Off-the-shelf 3B/4B/7B/8B/9B registry; no verified trained LoRA adapter routing |
| Rare 9B | backend/modelRegistry.js and backend/routingAlgorithm.js | Explicit opt-in and safety gates; escalation frequency and quality benefit not measured |
| Laya | backend/laya.js | Experimental, uncalibrated shadow heuristic; not a correctness guarantee or trained JEPA module |
| Memory | frontend/app.js | Browser history exists. Session memory, Obsidian promotion and RAG packet budgets are not implemented |

## Evidence gates before claiming a working product

1. One real local inference and one real cloud inference, separately recorded.
2. Cold-start latency, peak RAM and temperature with each candidate model.
3. Fixed evaluation prompts: extraction fidelity, reasoning correctness, routing
   decisions, actual executor, latency, cloud usage and 9B escalation frequency.
   Human-scored answers must be kept separate from heuristic confidence.
4. Raw-archive reconciliation for Plan C / Part C, formula history and training
   experiments. Gemini-era ideas are unconfirmed unless individually supported;
   they are not categorically discarded.

## Current blockers and recovery boundary

The latest repair verification found about 1.7 GB available RAM: less than the
3B cold-load budget. Do not force loading or kill unrelated applications to pass
a test. Recheck measured availability before attempting a real local run.

The legacy credential envelope cannot authenticate with the current machine seed.
Keep its original file and backup. Do not overwrite it, guess at successful
recovery, or reuse a secret from a transcript. Recovery requires the matching
legacy environment or a user-directed replacement credential in a separate store.
