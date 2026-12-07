# CHLOQ agent working agreement

This file applies to this checkout. It is project guidance, not authorization to
perform work outside the current user's request.

## Read before changing the product

Keep the installed Ponytail skill active for CHLOQ work. Use the smallest
complete change that preserves safety and verify the behavior it changes.

Start with [the current context entrypoint](docs/CONTEXT_CURRENT.md). It links
the original training, full product intent, research and current evidence.
Consult its domain sources before proposing replacements; a recent checkpoint
alone is not a complete context review. Report missing material explicitly.

Read [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md) and
[WORKFLOW.md](WORKFLOW.md). Use their linked implementation files to verify the
area being changed. [docs/DOCUMENTATION_POLICY.md](docs/DOCUMENTATION_POLICY.md)
defines review and enforcement. Historical conversation exports, root snapshots,
external AI advice and research protocols are context, not current code authority.

For routing, complexity scoring, model selection or training, also read
[the routing/training reconciliation](docs/ROUTING_TRAINING_RECONCILIATION_2026_11_23.md).
Reconcile the original Qwen LoRA scorer, historical Laya training, modular
experiments and current integration before proposing replacements. Report the
scope of context recovery and missing artifacts; recent handoffs alone do not
justify a claim that all historical context was recovered.

## Mandatory boundaries

- Work in `backend/`, `frontend/`, `scripts/` and their tests; preserve historical
  versions and unrelated edits. Inspect Git and jobs before starting workloads.
- Preserve the 900 MiB physical-memory floor, hard 85°C ceiling, privacy boundary,
  bounded execution, owned-process identity checks and sole capacity ledger.
  Swap/storage capacity is not physical RAM credit.
- Never fabricate task capability, correctness, calibration or successful local
  inference. A deterministic tool is not a model. Completion is not verification.
- Private requests must not enter logs, datasets, source, Git or external review.
  Never inspect credentials/vault contents merely to write documentation.
- Keep diagnostic runtime/model experiments separate from production promotion.
  Do not change Laya-Lab or train its owner's model without current authorization.
- Do not kill unrelated applications, weaken SELinux/isolation, execute generated
  code, erase broad directories, push or publish as an ordinary implementation step.
- Changes to documented contracts require corresponding documentation review and
  an explicit fingerprint-baseline refresh; do not refresh it to hide drift.
- Mirror only reviewed changes into `CHLOQ 3.0/chloq/`. Its test inventory differs;
  preserve unrelated differences. Keep `v3.0.1` and old project versions intact.

## Required handoff

Run `npm run docs:check`, scoped tests, and appropriate full suites as described
in [WORKFLOW.md](WORKFLOW.md). Report actual checks, failures, untested branches
and remaining acceptance gaps. Do not promise uninterrupted/background work
without a real supported runner. Ask when new authority is genuinely needed.

## Continuous authorized work

Within the current user's authorized project scope, a verified local checkpoint
is the handoff to the next highest-value feasible task in the same active turn.
Re-rank against the master plan, attack new approaches through the requested
council, implement, verify and keep moving without waiting for another continue.
Use commentary for checkpoint updates. Preserve a precise durable handoff for
interruptions; this rule does not create unattended/background execution or waive
private/native/release limits, genuine new authority or an explicit user pause.
