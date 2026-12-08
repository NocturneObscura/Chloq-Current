# Intact saved-note trial

An opt-in candidate, not a release fix. Start CHLOQ from this branch with
`CHLOQ_EXPERIMENT_INTACT_LOCAL_NOTE=1` and explicitly select Local Only and an
approved note. Eligible text requests get one intact local task: no model call
to decompose or validate. The previous conversation and the current approved
revision stay bound to the worker. The existing runtime, 3B selection for
unknown task demand, deadline, revision checks and refusal policies still
apply. Existing search heuristics can refuse a prompt before issue. No
alternative cloud or web route is allowed for a selected note.

The simulated HTTP check inspects the template and worker envelopes and
requires the earlier rule, the revised note, and the exact task binding. Its
output is synthetic. It does not validate thermal admission on hardware, answer
quality, cold latency, or private beta readiness.

For a native A/B, first use a qualified machine and no outbound credentials.
Freeze multiple unseen note-revision + earlier-rule cases before seeing either
arm's outputs. Keep the same model, exact note, history and cold state; if the
control selects a different model, report that pair separately. Log elapsed
end-to-end time, planner/validator/worker calls, exact correctness, and
rejections without recording real notes. Include a stale-revision negative
control and cases where the boundary equals the rule. Preserve the same
worker prompt assembly in both arms. Promote only after the agreed quality and
45-second cold checks pass; do not count synthetic completions as answers.
