# Experimental local planning slice

This candidate is separate from the narrow intact-definition shortcut, is off
by default, and leaves main unchanged. To evaluate it in isolation, set
`CHLOQ_EXPERIMENT_LOCAL_PLANNING_SLICE=1` on this branch and leave
`CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION` unset. It applies only to ordinary
short first-turn text with web and cloud denied, no saved notes or simulation,
and the existing HTTP request clock. Deterministic tools take precedence.

The planner and validator share at most 12 seconds or a third of the
then-remaining request, whichever is less. An elapsed slice stops the phase
through its cancellation signal and waits for that phase to settle before
returning a fallback. This does not prove cleanup; the existing scheduler,
ownership, hardware and whole-interaction gates are unchanged. If the parent
request stops, expires or its clock fails, that failure is not a license to
fallback. On slice expiry only, the existing intact offline route can try one
unmodified request without claiming that the decomposition was semantically
validated. It cannot add web or cloud outside policy.

Run `node --test experiments/offline-intact-definition/planning-slice.test.mjs`
for the deadline mechanism and `npm run docs:check` for fingerprints. The
ceiling is an experimental hypothesis, not a measured cold-start optimum.

On Linux with Node 22.15+ run `node --test experiments/offline-intact-definition/planning-slice-http.test.mjs`
for a real app HTTP safety check. A test-only module hook stalls the planner;
no model or network provider runs. With the flag on, the slice cancels the
planner and the real app refuses to publish a task because the local model is
unavailable and cloud is denied (HTTP 403). With the flag off, that same
fixture reaches the original request deadline (HTTP 504). This checks the
request wiring and refusal, not inference, latency, ownership or quality.
Before promotion, compare cold and warm complete answers on a qualified host
using the same model (and model files), deadline, hardware and fresh cases.
Include exact definitions, compound planning cases, no-output/refusal cases,
a true planner/validator timeout and a child-cleanup/ownership control. Measure
planner, validator and answer time, exact answer quality, and actual outbound
requests, not just whether a plan appeared. The current Linux VM has no
eligible native llama runtime or accessible thermal or cgroup inputs.
