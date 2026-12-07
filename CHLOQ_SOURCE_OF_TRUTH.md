# CHLOQ Source of Truth

Status: historical reconstruction, not a declaration that any archived snapshot
is the current working system.

This file consolidates the two primary context sources supplied by the project
owner:

1. `Conversation.md`, a roughly 4.5 MB, 20,192-line multi-AI development log.
2. The 256-message Claude project conversation named “Your first chat with
   Claude,” including its attached artifacts and pasted Antigravity/Hermes logs.

The Markdown contains repeated full conversation exports (including exact
duplicate lines hundreds of thousands of characters long). It was therefore
read as a chronological record after duplicate normalization, not interpreted
as 20,192 independent statements. Statements such as “implemented,” “fixed,”
or “verified” remain claims unless the corresponding code or test proves them.

## The most important correction

There is no trustworthy “present CHLOQ pipeline” that can be inferred by opening
one folder and describing whatever code happens to be there.

The project was repeatedly copied, reorganized, partially rebuilt, and worked
on by multiple AIs. Near the end, the Linux Qwen training setup was explicitly
torn down for a fresh start: the `qwen-lora` environment, model download/cache,
scripts, and related experimental setup were removed or scheduled for removal.
A new, separate `~/chloq-training` environment was then created. That training
experiment is not the CHLOQ application itself.

The surviving USB code is consequently an archive of candidate implementations,
not an authoritative deployed build. Future answers must distinguish:

- the intended system;
- historical implementations;
- AI-proposed changes;
- changes claimed complete but not independently verified;
- the later isolated cost-scorer experiment;
- features still on the roadmap.

## Project identity

CHLOQ is a device-aware local/cloud AI orchestration system intended to make a
normal chatbot use limited consumer hardware intelligently. Its central problem
is not “make another chatbot.” It is:

> Given a request, its decomposed tasks, the device’s changing capacity, model
> capabilities, privacy constraints, and cloud availability, decide what should
> run locally, what should run remotely, in what order, and with what safety
> margin—then present one coherent answer.

The target repeatedly used in design discussions was an 8 GB Ryzen ASUS
Vivobook Go 15-class laptop. The product should remain chatbot-first. Technical
diagnostics belong in a secondary “Distributive System” view/sidebar rather than
polluting the conversation.

## Non-negotiable user decisions

- CHLOQ should feel like an ordinary assistant, not a control panel.
- Routing must adapt to the current device and current pressure; a static local/
  cloud percentage is a failure.
- Algorithm A and Algorithm B began as comparison paths but the later direction
  was one integrated working router, not two permanent user-facing modes.
- The cloud implementation history used Gemini. Claude was a reviewer/adviser,
  not the intended cloud inference backend.
- Local work must preserve OS headroom. “Use all free RAM” is unsafe.
- Independent tasks may be parallelized; dependency order must be preserved.
- Decomposition and routing are distinct. Two task lists were not intended as
  two simultaneous algorithms.
- Testing needs deterministic/mock fallbacks so the system can be exercised
  without real models, keys, or ideal hardware sensors.
- Model-generated complexity labels are bootstrapping data, not ground truth.
  Real telemetry must eventually correct them.
- Privacy/local-only mode cannot silently conflict with a router rule that
  forces cloud use. That policy conflict must be resolved explicitly.

## Historical architecture, by phase

### Phase 1 — first prototype (June 2026)

The earliest design used prompt/task scoring to choose `local`, `hybrid`, or
`cloud`. Criteria included priority, reasoning need, ambiguity, context load,
local fit, cloud value, and confidence. Hybrid meant performing suitable local
work or compression first, then escalating what remained.

The initial implementation and UI were built quickly. This produced the core
concept but also static assumptions and several disconnected modules.

### Phase 2 — device-aware router and chatbot UI

The design evolved toward:

```text
user prompt
  -> task decomposition
  -> decomposition validation
  -> hardware/capacity measurement
  -> per-task complexity adjustment
  -> local/cloud routing
  -> dependency and parallel-batch planning
  -> local/cloud execution
  -> synthesis into one answer
```

The interface became a normal chat plus a Distributive System sidebar showing
hardware state, task breakdown, execution order, and routing ratios. A sandbox
mode was intended to test routing safely.

Local model tiers changed repeatedly: 1B, 3B, 7B, and 9B models were discussed
or detected at different times. These are historical capacity tiers, not a
guaranteed current inventory.

### Phase 3 — unified router, configuration, and safety repair

The A/B comparison direction was folded into one router. Configuration was
centralized after several AIs found duplicated loading and path inconsistencies.
Headroom reserve, task validation, planning, fallback behavior, key storage,
and web search were added or revised across many passes.

This is where many “completed” statements appear in the Markdown. They must be
treated as change reports, not independent proof. Some later snapshots contain
the files; that alone does not prove end-to-end correctness.

### Phase 4 — Part A, Part B, and Part C framing

The work was later organized conceptually as:

- Part A: local orchestration foundations—decomposition, capacity, routing,
  planning, headroom, execution, and synthesis.
- Part B: cloud fallback and API-key handling, including encrypted storage and
  rotation behavior.
- Part C: expansion features—memory, worked-example retrieval, vision, privacy,
  and related intelligence layers.

Part C was not one feature and was never uniformly complete. Its subprojects
were:

- C1: multi-key API “magazine,” rotating keys on rate limits/failures.
- C2: Obsidian-style long-term vault (`core.md` and subject folders), triaged
  by a small local model.
- C2b: rolling short-term/session memory, separate from the vault.
- C3: worked-reasoning RAG packets for known weak spots such as physics sign
  errors.
- C4: photo-to-notes/local vision first, escalating only when needed.
- C5: privacy-folder/vault mode with a hard local-only policy.

### Phase 5 — tensor/capacity direction and UI synchronization

Later discussions describe hardware as a capacity tensor/vector and task demand
as a cost vector, with routing based on their fit rather than one raw RAM value.
A budget ledger was added to track concurrent commitments. The ratio displayed
to the user was supposed to be the post-headroom decision, not a stale earlier
number. This phase also included attempts to keep backend metrics, frontend
gauges, and the routing decision synchronized.

The critical unfinished concurrency rule was:

```text
reserve capacity -> revalidate current state -> execute -> release reservation
```

Without an atomic reservation/ledger, multiple tasks can independently observe
the same free capacity and overcommit the machine.

### Phase 6 — complexity-scorer training experiment

The project explored replacing hand-written/keyword complexity scoring with a
small trained model.

The sequence matters:

1. DistilBERT/Hermes appeared as an early self-training/classification track.
   It was explicitly listed as lowest-priority, research-only work.
2. The user then focused on a downloadable, customizable 1–2B model.
3. Claude recommended raw Hugging Face weights for `Qwen3-1.7B-Base`, not an
   Ollama GGUF, because customization required actual training weights.
4. LoRA was chosen because full fine-tuning a 1.7B model on an 8 GB machine was
   unrealistic.
5. Training moved through several scripts (`train_lora`, v2, v3, v4, Linux),
   Windows path mistakes, duplicate project copies, and environment failures.
6. A 48-example curated dataset was an early proof-of-loop dataset. A later
   roughly 120-example synthetic/fixed dataset was a different stage. They must
   not be conflated.
7. A later prompt requested 150 examples across the full score range with
   category consistency checks. That is a generation specification, not proof
   that a trustworthy 150-example dataset was completed.
8. On Linux, the old `qwen-lora` setup was deliberately removed for a clean
   rebuild. A new `~/chloq-training` environment was created, dependencies and
   Qwen weights were downloaded, and CPU-only LoRA training ran for 21 steps.

The scoring rubric used five judgment-based factors:

- reasoning depth: 0–300;
- domain specificity: 0–200;
- ambiguity/judgment: 0–150;
- output load: 0–200;
- verification difficulty: 0–150;

Scores were clamped to approximately 20–980. The precision is intentionally
weak: a synthetic score of 640 versus 660 is not an empirical measurement.

The correct long-term training target is measured performance: latency, peak
RAM, CPU pressure, temperature change, success/failure, correctness/quality,
model used, retries, and route outcome. Synthetic teacher labels are only a
bootstrap prior.

## Known failures and lessons

### Application/code failures recorded in the history

- A JavaScript failure left the interface showing a static 40/60 ratio.
- Complexity values escaped their intended range.
- `public/` versus frontend/static paths diverged.
- `streamingHandler.js` existed without a reliable live path.
- `innerHTML` use created an XSS risk.
- The planner could drop tasks or mishandle `depends_on`.
- Config was loaded from multiple places with inconsistent resolution.
- Parallel planning had race/overcommit risks.
- Displayed hardware values and routing values could come from different
  snapshots.
- Physics sign handling exposed the weakness of pure model generation and
  motivated worked-example retrieval.
- Random or poorly calibrated routing damaged trust even when the UI looked
  convincing.

### Development-process failures

- Multiple AIs touched copies of the project and sometimes confidently claimed
  fixes that were absent, duplicated, or placed in the wrong tree.
- Gemini/Antigravity changes were specifically reported as having damaged or
  diverged from the intended design during some passes.
- Hermes/agent workflows edited or trained in the wrong folder on Windows.
- Training scripts and models were scattered across `Documents`, `Desktop`,
  Downloads, cache folders, and clone directories.
- Linux cleanup previously removed Wi-Fi/Bluetooth-related components. Later
  cleanup instructions therefore added strict one-at-a-time checks and avoided
  shared runtimes/drivers.
- The Linux root filesystem was nearly full. USB/model/cache placement and
  Python-version compatibility became part of the training story, not CHLOQ’s
  product architecture.
- Unbounded autonomous loops were rejected. Monitoring loops needed explicit
  stop conditions and read-only authority.

## What is evidenced versus what is not

### Evidenced as existing at some point

- Multiple runnable Node/JavaScript CHLOQ snapshots.
- Decomposer, validator, hardware vector, headroom, routing, planner,
  orchestrator, web search, key store, server, and chat UI files.
- Test and verification scripts that ran in at least some archived states.
- Qwen3-1.7B-base LoRA scripts, datasets, rubric, checkpoints/artifacts, and a
  Linux CPU-training attempt.
- `hardwarecapacity.js` and `budgetledger.js` artifacts in the Claude project.
- A competition/project-overview PDF.

### Not established as a trustworthy integrated current system

- That every module above belongs to one coherent version.
- That the final router performs real model inference end to end.
- That local/cloud percentages are calibrated or empirically optimal.
- That concurrent reservations are atomic.
- That API-key rotation, memory, vision, RAG, and privacy mode all work together.
- That the LoRA checkpoint predicts useful real-world cost.
- That any AI-authored “all tests pass” statement applies to the selected
  archive tree.
- That the UI screenshots or pitch PDF reflect executable behavior.

## AI/tool provenance

- User/project owner: originated the product intent, repeatedly corrected the
  architecture, demanded device adaptation and chatbot-first UX, and decided
  which directions to pursue.
- Gemini and Antigravity: major implementation and optimization passes; also a
  source of reported regressions, misplaced changes, and overconfident claims.
- Claude: audit/reconciliation, training guidance, dataset/rubric critique,
  safety warnings, and competition documentation.
- ChatGPT and Grok: additional reviews and architectural critiques recorded in
  the Markdown.
- Opus: associated with attempts to restore or recover a legacy/intended state.
- Hermes/OpenCode: Windows-side agentic setup/training operations; not the
  origin of CHLOQ and not required for its architecture.

No architectural idea should be assigned to an AI solely because that AI later
summarized it. In particular, DistilBERT was already part of the historical
self-training thread before Claude discussed Qwen; Claude did not uniquely
originate the whole model-training direction.

## Roadmap that survived the history

Ordered by engineering dependency rather than excitement:

1. Select one clean baseline from the archive and inventory its exact entry
   points. Do not merge snapshots by filename alone.
2. Trace one request end to end with deterministic mocks and record every data
   structure crossing module boundaries.
3. Lock one schema for tasks, dependencies, hardware capacity, task demand,
   routing decisions, reservations, and execution results.
4. Implement atomic reserve/revalidate/execute/release behavior and stress-test
   parallel requests.
5. Ensure the UI displays the exact decision object produced by the backend.
6. Establish local/cloud executors and synthesis with explicit failure paths.
7. Add privacy policy as a first-class constraint, resolving the contradiction
   between “never cloud” and hardware safety cliffs.
8. Add telemetry collection and evaluate the hand-written scorer before using
   any LoRA output in routing.
9. Only after the core is measurable, add C1 key rotation, C2/C2b memory, C3
   worked-example RAG, and C4 vision in small independently tested increments.
10. Treat continual/self-training as research with a frozen baseline, held-out
    evaluation, rollback, and correctness-first acceptance criteria.

## Rules for future collaboration

When the owner refers to old context, use this reconstruction first. Return to
the raw sources only when an exact quotation, path, date, or disputed detail is
needed.

Never say “the current pipeline is …” unless a specific selected baseline has
been identified and verified in the current workspace. Use one of these labels:

- **intended architecture** — owner-approved direction;
- **historical implementation** — present in a named snapshot;
- **claimed complete** — reported by an earlier AI but not independently proven;
- **verified now** — directly tested in the selected workspace;
- **roadmap/research** — not part of the baseline.

The next build should start from an explicit baseline decision, not from the
assumption that the largest or latest-looking USB folder is “best.”
