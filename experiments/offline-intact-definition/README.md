# Offline intact-first definition experiment

This is an opt-in candidate on a private experimental branch, not a fix on
main or a model-quality result. Set `CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION=1`
in the server environment. Only a short, single-definition, ordinary first-turn
request with both web and cloud disabled is considered. Images, simulations,
saved notes, history, explicit cloud mode and rejected request shapes stay on
their prior paths. The first deterministic tools still take precedence.

For the cohort, replace planner and validator calls with one unmodified task
for the existing model selector. This keeps the same request deadline and
hardware, worker, and outbound gates. It does not assert semantic validation,
quality, or that a later inference call will complete. Nothing is sent to cloud
when local prerequisites fail; the HTTP endpoint refuses the plan.

Evidence: the three planner/control tests pass, including an offline local
3B plan with synthetic hardware and a non-model readiness fixture. A separate
real HTTP check verified the no-cloud refusal on this unqualified Linux VM.
This did not run a model or measure answer latency. The baseline does not have
the experiment flag or matcher.

Next: on a qualified local host, compare warm and cold first-turn answers with
the same model and unchanged budget. Include compounds, prior turns, saved
notes, denied egress, and weak hardware as boundary controls. This narrow
cohort cannot establish that general cold routing or saved-note fidelity is fixed.
