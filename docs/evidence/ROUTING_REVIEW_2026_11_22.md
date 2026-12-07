# Routing and lifecycle reconciliation — 2026-11-22

Scope: the current `deployable-local-beta` working tree, including the earlier
November 22 repairs and unfinished private-alpha work. No branch reset, native
model run, publication or deployment. Historical Claude findings are leads;
static inspection is distinguished from reproduced behavior below.

## Reproduced and repaired

1. **Hardware ratio overwritten by specialist selection.** With synthetic
   available model files, 12,000 MiB available of 16,000 MiB and CPU temperature
   45°C, ordinary CPU load selected the 3B local worker. At 99.9% CPU load the
   safe ratio was below 0.10, but the specialist pass still selected local.
   `routeEligibleSpecialist()` uses ratio 1 for capability eligibility; it must
   not authorize work already rejected by the prior hardware decision. The
   orchestrator now invokes that pass only for an existing local route.
   RAM, temperature, capability and runtime admission remain independent vetoes.
   Deterministic utilities retain their existing separate policy.
2. **Cancelled waiters consumed queue slots until prior work ended.** With
   maxPending=2 and one active job, aborting a waiter did not return the second
   slot. The explicit FIFO now removes aborted waiters immediately. An aborted
   active job still occupies its slot until its work/cleanup finishes. Each
   enqueue captures its own AsyncResource so privacy, memory and outbound scopes
   cannot be inherited from the preceding request. Twenty cancellation cycles,
   subsequent work, active cleanup serialization and distinct policy scopes are
   covered by regressions.
3. **Permission refusal after HTTP success headers crashed planning.** The real
   HTTP Local Only reproduction refused the cloud plan only after writing 200
   headers; its catch then attempted 403 and raised ERR_HTTP_HEADERS_SENT. Plan
   validation/serialization now precedes success headers in both public and
   private branches. The HTTP regression requires 403 OUTBOUND_CLOUD_DENIED,
   zero credential/provider dispatch, and a subsequent healthy request.
4. **Mirror-only launcher fixture failure.** Four older tests used URL.pathname,
   which leaves spaces percent encoded. fileURLToPath repairs filesystem paths.
   This changes test portability, not the model launcher policy.

## Remaining alpha triage

| Historical concern | Current evidence | Alpha decision |
| --- | --- | --- |
| Cold-load timeout | Planner/validator invokeModel timeout is 30s, spanning queue/load/inference. Launcher separately caps its child command at 30s; native readiness has a nominal 90s budget but cannot extend the outer deadline. New cold hashing also costs time. No real large-weight timing was measured in this batch. | Open performance/recovery qualification blocker for native acceptance. A repeated abort/warm-up failure is plausible, not reproduced. Do not raise global deadlines or silently grant cloud fallback. Measure cold start on a qualified runtime; then choose a bounded startup/inference allocation within the original interaction deadline. |
| Failed cleanup lockout | cleanupUnconfirmed retains the sole capacity reservation. releaseIdleLocalRuntime can clear a known owned identity only after verified exit. A null retained identity cannot establish quiescence; SIGTERM-resistant processes have no escalation here. Existing synthetic lifecycle regressions cover quarantine and confirmed-owned recovery. | Open native recovery blocker. The quarantine is deliberate safety, not a flag to clear. Recovery needs positive original-process evidence; never free capacity or kill unowned work merely to restore availability. A TERM-to-KILL design would require separate identity/race review and verification. |
| Cancelled queue slots | Reproduced before repair and regression-tested after repair, including async policy isolation. | Repaired in this batch. Native cancellation/exit qualification remains separate. |
| Localhost model-server exposure | Launcher still binds 127.0.0.1:8080 without API authentication. Port-3000 Host/Origin controls do not cover it. No live native-server browser-origin/exploit test was run. | Open security qualification blocker for native acceptance. Other local clients can reach the service if running; browser cross-origin behavior must be tested against the exact qualified binary. Prefer per-instance authentication and restrictive origin handling across all runtime/probe consumers, with key-safe lifecycle handling. Loopback alone is not equivalent to CHLOQ admission enforcement. |

No safe thermal reading still blocks local inference by design. The earlier
November 22 repair already selects the hottest authoritative CPU sample; GPU or
NVMe temperature is not a substitute CPU sensor. Configuration fail-closed,
outbound authority, ordinary thread identity and explicit crypto import repairs
were preserved rather than repeated.

The older review's remaining decomposition, semantic coverage, general error,
static-serving and repository-hygiene claims were not promoted to newly verified
bugs by this scoped work. Model confidence remains uncalibrated; completed
execution is not answer correctness.

## Evidence and checkpoint

External receipts: `/workspace/transfers/chloq-routing-review-20261122/`.
`routing-red.log` preserves the hardware override failure; `queue-red.log` the
queue leak; `hardware-http-debug.log` and `hardware-http-server.log` the HTTP
headers crash. GREEN and final full-suite outputs are separate files.
`PREVIOUS_ALPHA_CHECKPOINT.json` preserves the prior candidate-source receipt.
Its older mirror failures are fixture-path failures, not a passing mirror gate.
The final VERIFICATION.json records subsequent actual counts and source hashes.
All regression inputs/providers are synthetic public fixtures; no native model
quality, laptop safety, cloud quality or Windows acceptance follows.
