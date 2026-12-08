# Explicit quantity rules for approved notes (private experiment)

The local model made a semantic boundary error despite seeing the correct evidence. A generic reminder did not reliably improve the real-model diagnostic. This is an opt-in deterministic alternative for instructions that the user has written as structured rules; it does not reinterpret ordinary prose. No change to the model, privacy mode, hardware policy, alpha acceptance, packaging or licensing. Do not ship this prototype as a production feature or promote its tests as native accuracy.

## Contract

Run from the experimental source checkout with `CHLOQ_EXPERIMENT_TYPED_QUANTITY_FILTER=1 npm start`. The new loopback POST `/api/project-memory/filter-quantity` is otherwise not registered. It takes the existing `projectMemory` selection (enabled project ID, current revision, exactly the two selected approved note IDs), `rowNoteId`, `ruleNoteId` and explicit false `outboundPermissions.web` and `outboundPermissions.cloud`. The usual private-request prohibition, bounded request, approval/Local Only policy, revision check and recall lease remain in force. The existing mass-only route is independent and not replaced. The public/browser distribution does not include this experiment.

Examples are deliberately compact JSON and use an explicit common unit. No automatic unit conversion, rounding, number extraction from text or model generation occurs:

```json
{"kind":"quantity-rows-v1","unit":"days","rows":[{"id":"A1","value":20,"tags":[]},{"id":"A2","value":14,"tags":["opened"]},{"id":"A4","value":19,"tags":[]}]}
```

```json
{"kind":"quantity-policy-v1","unit":"days","rules":[{"lower":null,"upper":{"value":20,"inclusive":false},"excludeTags":["opened"]}]}
```

This returns only `A4`. An explicit approved revision changing only `inclusive` to true adds `A1`, still excluding opened packages. The caller must use the latest revision; requests with a superseded revision refuse, not guess. A missing bound is explicit `null`; a legitimate empty result returns `ids:[]`. Unit disagreement produces `TYPED_UNIT_MISMATCH`; differing same-authority rule statements produce `TYPED_RULE_CONFLICT`, even if the current rows would produce the same answer. Rule arrays represent competing descriptions of the same policy, not rules to AND/OR or prioritize. Only identical normalized operators/values/tag sets agree; ambiguous or unsupported inputs refuse. IDs preserve spelling and order; duplicates ignoring case are rejected. Scope is exact: 128 rows, 8 competing rules, safe integer values, 16 lowercase tags per list, and the existing note size limit applies. Success indicates `llm_inference:false`.

Canonical references: [project architecture](../../ARCHITECTURE.md), [quantity evaluator](../../backend/typedQuantityExperiment.js), [unit tests](../../tests/typed-quantity-policy.test.mjs), and [loopback lifecycle tests](../../tests/project-memory-http.test.mjs).

## Verification

[Hosted Linux contract job](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48078553704/job/147520014115) at source `c2b4c3a78db8ec452ade7d16a02ca78f834c42d9`: 24/24 passed, including the two real loopback checks for default-off/privacy and current saved rules with disk-backed revision edits. The strict request returned A4; the approved inclusive revision returned A1 and A4; the stale request and conflicting policy were refused. Documentation fingerprints and source-app startup, denial of cloud execution and graceful shutdown passed. The red test previously hit 404 even when the new route was explicitly enabled. No model inference or production release acceptance was tested by this job.
