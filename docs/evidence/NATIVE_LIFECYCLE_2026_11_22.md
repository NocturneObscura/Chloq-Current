# Native lifecycle repairs — 2026-11-22

Scope: the existing private-alpha working tree on deployable-local-beta. The
previous1199source/1172mirror checkpoint and unfinished alpha work remain
preserved. No commits, push, deployment, model promotion or credential-store
access was performed. Tests use public fixtures and exact owned children.

## Decisions and behavior

- Queue and inference keep their caller allowances. Cold initialization has its
  own maximum90s budget including hashing, launch and readiness; all phases
  remain inside the original180s interaction deadline. Queue handoff and native
  launch check suspend-inclusive expiry synchronously, without relying on a
  delayed timer callback. Cancellation remains authoritative.
- The application retains foreground launch ownership. The native child waits
  until a unique per-attempt record is written and fsynced before exec. Failed
  startup carries an opaque, frozen, non-enumerable adapter recovery capability.
  It stops the original supervisor before examining publication, then confirms
  the original native process exited. Missing publication after guard exit means
  native code never ran; unknown/corrupt publication remains quarantined. Global
  PID files, a replacement listener and fresh config cannot redirect recovery.
- runtimeLaunch/runtimeTermination are platform-neutral contracts. Linux adapters
  alone implement foreground exec and pidfd stop. A future Windows adapter must
  retain process handles and provide equivalent positive-exit evidence; it is
  unimplemented and fails closed. No new pidfd API is exposed in core routing or
  capacity accounting. Existing native discovery/metrics/CLI remain Linux-only.
- Cleanup uses bounded TERM/KILL through a pidfd opened and checked against the
  retained original identity. Missing /proc observations while its handle is live,
  denied access, bad clock/API, malformed result or lack of readable exit cannot
  release capacity. Existing unknown legacy null-owner holds cannot be made safe
  by inventing an owner. The model-process contract is not arbitrary descendant
  cleanup or hostile-account isolation.
- Local requests require verified authenticated ownership. A responsive unowned
  listener, including503/loading, receives no prompt/tokenization data. A changed
  owner before generation refuses without a phantom reservation. Ordinary,
  private and selected-memory execution all enforce the canonical loopback
  endpoint. Protected inventory/probes/generation use a private per-runtime
  bearer file, reject unsafe files and refuse redirects. The native UI is disabled,
  same-origin policy requested and inherited LLAMA_* options scrubbed.
- API-key protection does not isolate a malicious owning account that can read
  its0600 file. Health remains anonymous. Old private runtime key/journal files
  are retained rather than erased broadly; keys are never reused. Native-only
  Python/pidfd prerequisites are checked separately from the Node-only app preview.

## Verification boundaries

RED/GREEN receipts are in /workspace/transfers/chloq-native-lifecycle-20261122.
They cover initialization versus inference, synchronous queue expiry, no launch
after expiry, owned-only content transport, destination/redirect restrictions,
opaque startup state, publication before native exec, cancelled initialization,
TERM resistance with unrelated-process controls, inaccessible/missing observations,
false exit events, private boundaries, semantic fallback fidelity and packaging.
The initial full run had11 failures: a new package minimum-file bug, two outdated
fixed-error assertions and cleanup fixtures tied to numeric process.kill instead
of the adapter. The package bug was repaired; fixtures now exercise the stronger
owned/authenticated contract, and an exit-order assertion now requires an actual
confirmation event. Initial failures are preserved, not hidden by passing retries.

Actual pinned b12342 empty-model HTTP evidence verifies401/no or wrong key,
200/authorized empty inventory,403/hostile origin, key absence from argv/logs and
exit confirmed through the shared adapter. The production managed launcher was
also tested with a fixed inert dummy executable and public tiny GGUF fixture.
Neither evidence loads a real model or establishes reasoning quality/performance.
Final source/mirror, minimum-Node compatibility and diagnostic outputs are in
VERIFICATION.json; current reviewed-source hashes are preserved separately.

## Remaining acceptance gates

Actual large-model cold-load timing, native runtime/model role qualification,
useful whole answers/routing advantage, genuine temperature and target laptop
resource/thermal evidence, Windows implementation and prior data-recovery gates
remain open. The software repairs do not remove native crash holds or invent
thermal telemetry. The alpha is not declared ready from these checks alone.
