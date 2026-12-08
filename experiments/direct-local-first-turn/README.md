# First-turn Local Only timing experiment

This private branch adds a default-off A/B arm. With
`CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN=1`, an explicitly no-web and
no-cloud, eligible first-turn text request skips both model-planning calls.
It preserves the original prompt verbatim, with unknown complexity and an
unverified semantic verdict. The same routing, model, hardware, runtime
ownership, permissions and original interaction deadline still apply.
Deterministic tools take precedence. Selected notes, private scope, existing
history, images, simulations and explicit web requests do not enter this arm.

`node --test tests/cold-intact-experiment.test.mjs` uses only software fixtures
and verifies the actual HTTP field mapping on Linux. It does not run inference,
qualify a host, or prove quality/latency. A normal request can still be refused
on an unqualified host; no helper writes synthetic telemetry in production.

On a qualifying host, compare the default arm to this arm with the exact
same runtime, model tier, machine, task, interaction deadline and cold-start
state. Record planner, worker and end-to-end times independently, exact
answers, refusal and confirmed cleanup. Score held-out answers blind to arm.
Changed model identity or warm state makes a pair non-comparable. Verify no
outbound transport. Do not promote unless held-out answers meet the same
quality bar with genuine timing improvement. This arm does not address the
separate saved-note and earlier-rule correctness gate.
