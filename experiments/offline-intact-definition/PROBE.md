# Compare offline routing candidates on actual hardware

Run the server in a dedicated disposable profile from the tested checkout,
at loopback only, with no provider credentials and `CHLOQ_REQUEST_BUDGET_MS=45000`.
Benchmark baseline `c9050a61` with the experimental flag absent, then the
candidate with `CHLOQ_EXPERIMENT_OFFLINE_INTACT_DEFINITION=1`. Verify and record
the same real SmolLM3 3B model bytes/runtime, non-treatment settings and host.
The probe does not start the server or install assets. It only runs the
following already-qualified local setup through CHLOQ's ordinary endpoints.

```sh
node --test probe.test.mjs
node probe.mjs PORT baseline parallax
node probe.mjs PORT candidate parallax
node probe.mjs PORT slice parallax
```

The optional `slice` arm is for the separate
`CHLOQ_EXPERIMENT_LOCAL_PLANNING_SLICE=1` experiment described in
[PLANNING_SLICE.md](PLANNING_SLICE.md). Leave the definition flag unset for
this arm. A `slice` response is comparable only when the server acknowledges
slice expiry with both routing and validation markers. If planning finishes
normally, it is not counted as this treatment. The baseline rejects both
the current slice marker and the older slice-timeout reason. Keep a separate
count of refusals and unmatched trials; do not drop them from a denominator.

Other frozen synthetic requests are `elasticity`, `escape-velocity`, and
`angular-momentum`. Counterbalance arm order and verify actual residency
and owned shutdown separately: the probe neither labels cold/warm nor
claims its interaction-cancel response proves quiescence. Capture both
arms' planning and end-to-end time on the same end-to-end deadline. A
changed route, model, permission, or dependency returns an unpaired
result; it is never scored as a speed win. Preflight now records fixed reason
codes for an unavailable or invalid status report, different model ID, missing
model files, or failed snapshot. Conflicting readiness rows stop before any
planning call. Preflight does not accept advice from report text or persist
local file paths.

Review the answers without arm labels first: parallax requires apparent
position change between viewpoints; elasticity requires recovery after
removing the deforming force within the elastic limit; escape velocity
requires the minimum speed to escape gravity without further propulsion
under idealized conditions; angular momentum must distinguish rotational
momentum from angular speed (e.g. reference-point dependence or position
cross linear momentum). Reject material contradictions or omissions,
even if a response is faster. This four-case diagnostic cannot qualify
general routing, saved-note accuracy, or a release.

In the Linux VM, five mock-HTTP checks passed and the real source app
refused the separate preflight without a qualified installed runtime.
No model answer or speedup was measured.
