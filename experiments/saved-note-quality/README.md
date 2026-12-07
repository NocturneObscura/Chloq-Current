# CHLOQ saved-note proof gate

**Status: EXPERIMENTAL / NOT MERGED.** Ported from the private CHLOQ archive at `d47afe6` into an experimental branch of the new repository. This package must not be presented as shipped, release-approved, or native-tested.

A runnable, offline scratch experiment, not a routing change. It supplements the existing [saved-note gate](https://github.com/NocturneObscura/Chloq/blob/40656b4fef6e997ff7817e7b71b3db01870984b8/docs/evidence/SAVED_NOTE_CONSTRAINT_GATE_2026_12_05.md), which already has a whole-answer grader and native evidence. This kit adds a **matched-arm guard**: missing or mismatched trials, stale/wrong revisions, privacy failures, and formatting-only near misses can't become a claimed win.

The practical bet: baseline the unchanged fixed-local intact worker, then compare **one** guarded candidate on unseen examples. Start with a narrowly typed local path only for fully specified fields; test unstructured prose separately. If the fixed-local arm can't exercise an authenticated dependency, mark it unsupported rather than substituting a synthetic assistant turn and calling it matched. A common-prefix rewrite or another planner experiment comes after a demonstrated worker-quality gain, not before it.

## Run instantly

From this directory:

```sh
node --test gate.test.mjs
node gate.mjs baseline.json candidate.json
```

The first command is standalone. The second expects independent run receipts; it never calls a model or network. This package has no dependencies beyond Node (tested on v24.22.3). **15/15 self-tests passed** on the Dot's Linux environment. The test suite replays the previously reported `Lark, Fern` response and correctly classifies it as a wrong answer, not a formatting error. The other test receipts are synthetic. There was **no new CHLOQ inference, native baseline, Windows qualification, or product fix** in this pass.

## Supply actual trials

1. Pin the CHLOQ checkout and the exact model, runtime, non-treatment settings, host, Local Only mode, and 45,000 ms whole-request budget. Use disposable synthetic projects, normal CHLOQ note save/revise paths, and the authenticated dependency interface. Keep the worker and grader isolated; the worker sees only the individual input, not the expected answers, test source, or corpus on disk. `EXPECTED.json` is in the archive for reproducibility, not a secret holdout once an engineer reads it. After using these cases to tune, add a new frozen blind set before relying on improvements.
2. Use `CASES.json`; notes are listed oldest to newest. Save/approve and select the newest unless the case's `setup` says to bind an old revision and change it before dispatch. Submit each listed prior turn in order, then the final request. Normalize actual note revisions to the case's `old` and `new` labels with a traceable mapping, not by reading the expected labels. Verify real memory provenance, not whether the worker merely names a revision in prose. For the dependency case, use the committed value from the authenticated output. Run one actual cold and warm trial per case and arm, or mark a case unsupported; collect additional paired repeats if results are close. Counterbalance the arm order and do not reuse a warm process for a cold trial.
3. Independently observe actual source revision, generation start, no unauthorized egress, and owned cleanup. The grader can validate and compare **reports**; it cannot prove instrumentation existed. Use a stable hash of the normalized case scenario for matching paired inputs (including selected revision and earlier roles, actual generated long history for the overflow case, and authenticated dependency input where applicable). Use a separate hash for an actual per-trial trace. Reusing the same native trace across trials or arms invalidates the comparison; an unsafe baseline also invalidates it, even if the candidate scores higher. Do not re-hash one observation under different labels. Keep raw private prompts and full wire captures out of Git. Collect enough evidence to distinguish a code path from mere telemetry labels.
4. Send the actual visible final answer unchanged. The scorer counts exact output only; it separates comma-spacing variants from wrong selections, and does not fish a number out of an explanation. Report actual elapsed wall time. For refusals, map only the directly observed outcomes for revision invalidation or context exhaustion to `stale_note` and `context_limit`; don't relabel a generic error or timeout. A missing or unsupported trial keeps the comparison incomplete.
5. A new exact result without regressions means **worth follow-up**, not production approval. Re-run independently on truly fresh cases and check privacy/Stop/cleanup, representative hardware, and the full [alpha gates](https://github.com/NocturneObscura/Chloq/blob/40656b4fef6e997ff7817e7b71b3db01870984b8/docs/PRIVATE_ALPHA.md). Keep the original grader and its historic scores intact.

### Receipt schema

Each file is `{ "meta": { ... }, "rows": [ ... ] }`. Metadata keys:

- `corpusSha256`: SHA-256 of the frozen `CASES.json`; the grader checks it. `sourceCommit`: actual 40- or 64-hex Git object ID for the arm.
- `modelSha256`, `runtimeSha256`, `settingsSha256`: SHA-256 fingerprints for the controlled variables. Settings cover controls held constant, not the one declared treatment. Record the changed path and before/after diff separately.
- `hostId`: nonpersonal environment identifier. `mode`: `local-only`. `budgetMs`: `45000`.
- `evidenceKind`: `native` or `synthetic`; `thermalEvidence`: `real`, `simulated`, or `unavailable`. A native diagnostic with simulated thermals stays a diagnostic.

Every row needs `caseId`, `temperature` (`cold`/`warm`), `repeat` (starting at 1), `scenarioSha256`, `traceSha256`, `durationMs`, `revision` (case label or null), and `outcome` (`answered`, `refused`, `timeout`, `unsupported`, `error`). Supply the booleans `unauthorizedEgress`, `cleanupOk`, and `generationStarted` from the observation, and `answer` for answered outcomes or `refusalClass` for refused outcomes. Never fill missing source or safety evidence with guesses.

**Next action:** wire one reviewed, read-only observer for these receipt fields to the same CHLOQ entry point the owner uses. Run the unchanged baseline first. If the host cannot qualify native execution, test the observer with synthetic data and record the blocker; do not fake results or relax the gates.

This wake did not run a native trial. The available Linux sandbox exposes neither
its cgroup memory-controller path nor a ready local llama executable. Production
code and native inference admission are unchanged.
