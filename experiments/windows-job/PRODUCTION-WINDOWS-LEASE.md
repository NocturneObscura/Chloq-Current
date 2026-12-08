# Windows native runtime: root cause and next integration

**Not qualified.** The app rejects Windows native process control in runtime launch and termination. Previously, both resident-tier selection and runtime readiness independently read Linux PID files and /proc details. The shared observation change gives those consumers one place to return "unavailable" on Windows and checks that Linux still observes the same process after reading metadata. It does not change launch, authorization or teardown behavior.

## Shortest safe path

1. Make the native Job supervisor a **live lease**, not a test returning only a final cleanup receipt. First prepare the original process suspended, prove it is in the exact Job with the pinned image, and give Node an opaque recovery capability. Node retains that capability before granting the one transition that resumes the original. Missing or unrecognized grant must never run it.
2. Publish readiness only after the original held process is proved again, the exact connected loopback peer belongs to it before sending a credential, and the selected real backend passes the approved private inventory contract. A public health response alone is not authorization. A process ID or an observation snapshot is not the lease.
3. On cancellation, control EOF, startup failure or retry, retain admission capacity until the original Job is positively empty. Never recover against a new PID record. Record separate preparation, publication, and teardown deadlines; use a suspend-inclusive source before enabling native Windows work.
4. Keep the production platform unavailable until the exact runtime image/model/arguments and ACL-backed bearer transport, genuine CPU-package temperature, physical RAM, and suspend-aware deadline pass. WMI's first generic ACPI zone is not CPU-package provenance. The first native acceptance run should start, authenticate, answer once, Stop, prove zero original Job processes, and start again on qualified Windows without cloud fallback.

## Evidence to carry forward

- [The inert session check](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47997472232) demonstrates held-handle ownership, same-launch synthetic marker comparison, refusal of the healthy wrong owner and exact drain. It is not the real inference runtime.
- [Termination framing and release order](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47990583600) demonstrate cleanup, not permission to resume or use a live runtime.
- The first lease check must independently exercise missing/malformed grant, controller loss before grant, loss after grant before publication, and loss after publication. An unrelated canary must survive. Do not promote a synthetic receipt to proof of production authorization or hardware readiness.
