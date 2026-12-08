# Run the saved-note prose gate on a qualified Linux host

**Not a passing result.** Use only synthetic fixtures and a disposable local
profile. No paid, cloud-model, or real project-note traffic. This runbook
judges the actual app, not the model in isolation. Do not substitute the
typed filter, a mock, or `scripts/lib/paired_inference.mjs` (that helper
explicitly excludes Project Memory scope).

## Qualify, then pin

- Use the same supported physical Linux host and normally admitted owned
  llama.cpp worker for both arms. Put the disposable profile outside the
  source checkout with safe non-Git ancestors. Keep the keystore empty.
- Run `node scripts/paired_inference_preflight.mjs` for observations only.
  It deliberately reports BLOCKED and exits 2; neither that report nor a
  missing runtime hold grants admission. Require real thermal readings,
  live memory/cgroup telemetry, a verified executable and model, and the
  normal ownership, cancellation, and request gates. No synthetic
  temperatures, guard patches, admission callbacks that always pass, or
  manually launched unowned replacement processes. If startup refuses,
  write down the gate and stop the native trial.
- Before seeing outputs, pin both Git SHAs and the one treatment diff,
  GGUF and runtime binary digests, chat template, sampler/seed, output cap,
  context limit, exact fixture and oracle digests, host/profile, local-only
  policy, and a 45,000 ms whole-request deadline. Plan a counterbalanced
  cold/warm order, with independently observed owned cleanup before each
  genuinely cold repeat. Score held-out examples you have not tuned on.

## First native diagnostic

1. From the pinned checkout start the ordinary app with loopback
   `CHLOQ_HOST=127.0.0.1`, `CHLOQ_REQUEST_BUDGET_MS=45000`, fresh
   `CHLOQ_PROJECT_MEMORY_DIR` and `CHLOQ_KEYSTORE_DIR`; use the reviewed
   local runtime configuration. Do not import any test mocks. Choose Local
   Only and do not grant web access.
2. Follow the [production HTTP contract](../../tests/project-memory-execution-http.test.mjs)
   for the request shape, not its test runtime. Save a synthetic Alder note
   through `POST /api/project-memory/save`, then save Indigo as its revision
   using the first response's project revision and stable note ID.
   Select only the approved new revision. Read the exact current note,
   source and revision back independently of the model output.
3. Use the frozen `indigo-strict` case from [CASES.json](CASES.json).
   `POST /api/orchestrate` sends the original prior user turns and the
   final case request, the selected `projectMemory` descriptor, and
   `outboundPermissions: { "cloud": false, "web": false }`. Let CHLOQ
   produce the plan. `POST /api/execute-task` using only the issued
   task/interaction; mirror the app's pending-turn history, including the
   current user message on the normal worker path. Do not forge a planner
   result, an interaction, a dependency, or an assistant turn.
4. Observe the final worker's actual local template and generation
   messages using [WIRE_ATTESTOR.md](WIRE_ATTESTOR.md), not the planner's
   messages or duplicated copies of one edge. Track elapsed whole-request
   time and independently observe model execution, absence of unauthorized
   egress, and owned cleanup. If no worker starts, log the actual route
   failure/timeout rather than substituting manually invoked inference.
5. A second run may explicitly restate the criterion as the final user,
   purely as a positive diagnostic control. Report it separately: changing
   the user's request is not a same-input accuracy gain. For a candidate
   fix, keep the request fixed and declare only the candidate treatment.

## Acceptance

- Exact at Indigo is `Fern`. `Lark, Fern` is wrong, even with perfect
  source and history provenance. A clarification on an answerable case,
  generic refusal, wrong-format output, timeout, or unsupported route is
  **not exact**. Do not count a larger refusal rate as better accuracy.
- Use fresh frozen strict/inclusive/half-open, correction, buried
  exception, no-match and untrusted-note-footer contrasts. Guard cases
  separately include stale selected revision and measured over-budget
  history; the expected refusal must match the observed reason and issue
  **no generation**, not merely return no text. Verify Stop and owned
  cleanup separately.
- Feed authentic matched receipts into `node gate.mjs BASELINE.json
  CANDIDATE.json` for the original frozen corpus. If extending it, freeze
  a distinct blinded oracle before runs; do not edit the old oracle or
  score exploratory examples as holdouts. The existing grader requires
  equal model/runtime/settings fingerprints; a model-comparison proposal
  needs a separately preregistered protocol and remains non-matched under
  this grader. Never invent a receipt, normalize a wrong answer into
  exact, or classify a refusal by guessed intent. Even acceptable paired
  native evidence is not general alpha or Windows release qualification.
