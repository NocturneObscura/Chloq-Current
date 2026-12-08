# CHLOQ alpha gate follow-up — 8 Dec 2026

This is an internal engineering and distribution checklist, not a license,
author attribution, legal determination, or alpha approval. See the
[exact installed package receipt](https://github.com/NocturneObscura/Chloq-Current/blob/a3cfc1574b4461db524cc816bbda1bd66dc864f8/experiments/corrected-browser-lifecycle/README.md).

## Hardware: two environments exercised

Exact app source: `38de14867ff588f5bb4d9cdaf8ecd55a9703d8bb`.

- Managed Dot Linux: the local doctor saw a known executable but reported
  no app-verified available memory or CPU sensor. It exited 2 with
  `TEMPERATURE_UNAVAILABLE`; model inference never started.
- [Clean GitHub Ubuntu 24.04 Actions runner](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48051384112/job/147425691418):
  the production collectors saw 7,126 MiB available and cgroup v2 in three
  consecutive reads. CPU temperature was null in every sample. The sole
  visible hwmon driver was NVMe; no thermal zones were exposed. That
  is drive instrumentation, not a CPU sensor. Workflow success means
  observations were collected, not admission. No weights were downloaded
  or model run attempted on this runner.

### Next actionable route

Use an authorized physical Linux system with supported CPU hwmon
(`k10temp` or `coretemp` are examples) and authentic available-memory telemetry.
A different runner is a candidate only if it actually exposes both. Verify
the exact source pin and independently reviewed runtime and model under
normal ownership. The 3B `doctor` policy floor is 4,064 MiB and the 4B
floor is 5,164 MiB before real workload admission; these are not observed
peak requirements. With the model in its registered directory, run
`node scripts/doctor.mjs --profile local --tier 3B --json` read-only.
A diagnostic is not the admission decision. Do not try to qualify based
on NVMe temperature, thermal guesses, loopback-only frontend behavior,
changeable timer ceilings, a direct reference model, or a VM without the
right signals. Windows ACPI zones are diagnostic, not a supported proof
of CPU temperature in this source; the installed browser preview is
Linux-first. With genuine observations, follow the
[pinned saved-note runbook](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba81/experiments/saved-note-quality/NATIVE_PROSE_GATE.md)
and the browser procedure in the prior receipt. Start with cold/warm
diagnostic before spending time on the full frozen set.

## Distribution: exact owner-only preview first

Manifest SHA-256:
`73b4a7c492c47d4723eec7e26c0d437e71e2359bd4608ddab9093d6cb6768396`.

The package build is explicit, not a general checkout or history export.
There are no bundled dependencies, model weights, native binaries, or
repository history. The repo-root README and packaged LOCAL_PREVIEW use
all-rights-reserved wording. The inspected pin did not provide a root
LICENSE or NOTICE file. Absence of an attribution marker is not proof that
every file is original or redistributable. Do not add runtime or model bytes
without new authorization and review.

For any external distribution, record the responsible rights holder,
document owned work and any third-party items/permissions that cover this
release surface, and settle what named testers may do with the package
without granting reuse. A user statement should cover this exact manifest
and identify any exclusions or other contributors, not certify all of
GitHub. If there are exceptions, trace each to its permission/notice or
exclude and rebuild/re-audit before use. Leave the development repository
and any private history untouched. A public GitHub source snapshot
admits platform view/fork rights; use an explicitly reviewed separate
surface only if that choice matches the approved audience and terms.
No recipients were added and no rights were granted here.
