# Enforced cloud software profile

Reviewed: 2026-11-07. Opt-in developer diagnostic, not native inference,
ASUS performance emulation or deployment acceptance.

Run from the canonical checkout:

```bash
node scripts/run_constraint_profile.mjs --cpus=2
node scripts/run_constraint_profile.mjs --cpus=4
```

The supported host is Linux with UID1000, Git, a reachable local Docker socket
and an already-local `node:24-bookworm-slim` image. The runner resolves its
immutable image ID and uses `--pull=never`; it installs/downloads nothing.
It always selects `unix:///var/run/docker.sock`, clearing inherited Docker
endpoint/context/TLS/API selectors while preserving normal Docker configuration.
Never redirect it to an unrelated daemon or start/reconfigure one as a fallback.

## What is enforced and observed

Each fresh container has a 4GiB application-memory limit, CPU-time quota of2or4,
no swap (`--memory-swap` equals memory), PID limit128, private cgroup namespace,
UID/GID1000, zero capabilities, no-new-privileges, read-only root/code mount,
network `none` and bounded128MiB `/tmp`. No GPU devices, host socket, source
checkout, home, models, runtime or credential store are mounted. The source is
a fresh copy of reviewed backend JS/JSON, exact selected public tests/fixture,
package metadata and the probe helper. It is not a recursive repository mount.
Backend bytes must match the existing reviewed documentation fingerprints.

Before any workload, the probe reads actual namespace-root controller files.
Unknown/mismatched limits, writable cgroup controls, unexpected privilege/devices,
missing aggregate memory/peak/OOM or CPU counters refuse. The production memory
reader must observe4096MiB; ordinary hardware admission is recorded using real
observations, never an invented temperature. No model is dispatched regardless
of that result. Existing runtime/model holds remain unchanged.

A128MiB resident child checks aggregate descendant memory accounting; six short
CPU children check shared membership and CPU usage/throttling. Nine selected
software test files then exercise memory limits, reservation boundaries, thermal
refusal, fallback/routing policy, typed tools, shared budgets and project notes.
These tests include synthetic hardware fixtures: their assertions are distinct
from the unmocked kernel observations. A failed/skipped external test run is
never retried unbounded and relabelled constrained success. Any software-scope
OOM/event increase or counter regression fails the diagnostic even if tests
exit zero.

A separate192MiB container intentionally exhausts its tiny budget with a bounded
page-touching child. Acceptance needs a child SIGKILL and increased kernel
`oom_kill` counter with its reporting parent alive. Exit137 or Docker's PID1
OOM flag alone is insufficient. This expected negative control is not application
OOM recovery, safe model inference, or permission to reduce the900MiB native
headroom floor. No4GiB OOM or host-wide cache flushing is induced.

## Evidence, timeouts and cleanup

The command prints a fresh private `/tmp/chloq-constraint-*` evidence directory.
`inputs.json` and `receipt.json` identify source commit/dirty state, exact staged
file hashes, host-supervisor hash/Node version/arguments and image ID. Per-run
receipts contain actual caps, descendant measurements, peak/events, CPU identity,
software status and selected Docker lifecycle/cleanup metadata. Proxy environment
and full inspect configuration are not persisted. Unknown values remain unknown.
Receipts from a dirty checkout identify captured bytes; they are not attestations
of a clean release or of a hostile filesystem/process.

The workload attachment deadline is90seconds; selected tests have a70second
subdeadline. Each Docker control/cleanup command has a10second timeout and
bounded output. At most eight such control waits surround a workload, giving
170seconds of command waits per container. Startup metadata and the second
control container are separate diagnostic steps. This is not a hard wall-time
guarantee for blocking host filesystem I/O, nor a change to the application's
180second interaction budget.

The outer Node supervisor retains the full container ID and a fresh owner label.
It verifies both before signaling/removing; no broad prune, name-based kill or
`--rm` hides lifecycle state. SIGINT/SIGTERM cancel workload/setup commands, then
allow bounded cleanup to finish even if another signal arrives. Exact stopped
state is persisted before removal; removal is confirmed separately. Failure to
persist that mandatory evidence retains a **stopped** container and reports
`cleanup.confirmed=false`; result-write failure cannot erase its ID from the
summary. If disk writes are unavailable, stderr reports an incomplete-evidence
error with the owned ID. Do not claim cleanup if stop/inspection/removal is
uncertain. SIGKILL of the supervisor or a broken Docker daemon cannot be made
safe by a JavaScript signal handler; retained IDs/evidence require deliberate
operator diagnosis. Never signal a reused/unknown identity.

The profile leaves its public diagnostic evidence/staged code for inspection.
Retained stopped containers are not automatically reclaimed after uncertain
failures. This is a developer command, not a background daemon or a preview
installer. It is intentionally absent from the code-only preview allowlist.
Concurrent hostile source mutation is outside its host-side staging guarantee:
files are size-checked before reading and backend captured bytes are hash-checked,
but this is not a general adversarial filesystem sandbox.

## Limits of the result

FourGiB is an aggregate application budget, not an8GB physical laptop with4GB
free. Percentage-based routing can differ. CPU quota constrains CPU time, not
Ryzen7520U cores, instruction set, cache, memory bandwidth, clock or thermals.
Parent quotas/contention may be tighter than the visible child namespace. Memory
includes descendants and charged cache/tmpfs, not just process RSS; no swap or
reclaim credit is added. Cold/warm cache conditions are not hardware-matched.

Native load/prefill/decode, useful model answers/recall, real hybrid quality,
crash recovery, sustained temperature and ASUS/Fedora acceptance remain separate.
The physical machine is still needed for target performance qualification.

## Verification

```bash
node --test tests/constraint-profile.test.mjs tests/constraint-profile-cli.test.mjs
```

CLI fault fixtures intercept Docker in an isolated PATH; they never contact a
real daemon and establish lifecycle logic only. Actual2/4CPU profile runs,
small memcg-OOM control and a supervisor interruption probe establish the
separate kernel/lifecycle evidence. Preserve both the failures and fixes.
