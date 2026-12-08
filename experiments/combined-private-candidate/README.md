# Combined private candidate

The private [reviewed browser candidate](https://github.com/NocturneObscura/Chloq-Current/commit/b8280798a811ac9e77440c7803a8c113903acef0) and [opt-in typed quantity experiment](https://github.com/NocturneObscura/Chloq-Current/commit/fc0f97d4afffcbc2ae112c8805e9559a486d1876) developed from separate branches. This combines their verified changed files and reconciles only the overlap in source fingerprints. It does not change the current downloadable private browser preview or make a release. The typed quantity and mass routes remain opt-in, do not interpret prose and do not qualify native inference or thermal behavior. No app configuration defaults, distribution visibility, or licenses were changed. The original repository remains untouched.

The exact combined source is tested on a clean hosted Linux checkout using the existing full source suite and no-model app smoke. Prior real Chrome evidence was collected on the browser parent, not re-run as part of this combined CI. No external distribution is approved.

## Verification receipt

[Hosted Ubuntu 24.04 job 147531087639](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48081669233/job/147531087639) checked out `e7c1f5032ec0b327ee01a92699a85439585c0a81` and passed on December 8, 2026 at 8:05 PM IST. `npm test` reported 1,336 passed, zero failed, zero cancelled, zero skipped. Documentation fingerprints passed. `npm run check:web` served the browser assets, denied a cloud request in Local Only mode and shut down gracefully. It did not start a native model or run a real Chrome session on this commit.

**Alpha hold:** exact software integration passed; native inference under production thermal controls and ordinary saved-note reasoning on unseen cases remain open. See the [physical validation kit](https://github.com/NocturneObscura/Chloq-Current/blob/8fd5bc730a79460610ac9e2b6f7b1210c797a7cb/experiments/physical-validation/README.md) and [native prose acceptance plan](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba81/experiments/saved-note-quality/NATIVE_PROSE_GATE.md). No change to release scope or licensing.

## Clean install and real Chrome

[Both jobs passed on the exact combined source](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48085253798). A fresh Ubuntu runner built, extracted, verified, and installed 114 code-only files. It rejected a deliberately changed README in the extracted copy. Real Chrome confirmed that cancelling close by click or Space preserves the draft, confirmed close clears it, and a clean close does not prompt. No artifact was published. No native model ran.

## Physical check on this exact source

Use two separate private checkouts: one of the exact source `e7c1f5032ec0b327ee01a92699a85439585c0a81` and one of this runbook with `validate.mjs` and `native_note_trial.mjs`. From the exact source checkout run `node scripts/build_local_release.mjs --out /absolute/new-package-directory`. Expected archive SHA-256: `9ad3df339846b392230ef2db2c5f9f0a89c563223f5327bdc385daa510fbc816`; expected manifest SHA-256: `9b8e56e6bd4836d5080599b226fe57212121a18763ec39344e66bb11bdfb0848`.

From the runbook checkout run `node experiments/combined-private-candidate/validate.mjs /absolute/new-package-directory/chloq-local-preview.tar.gz`. The read-only preflight reports real temperature and process controls; it rejects a mismatched archive before extraction. For the optional single native case, follow the [unchanged runtime, model and safety instructions](https://github.com/NocturneObscura/Chloq-Current/blob/8fd5bc730a79460610ac9e2b6f7b1210c797a7cb/experiments/physical-validation/README.md#run-one-command-on-a-physical-linux-host), using the validator in this directory, not the original validator pinned to the older preview. This version changes only the three source/archive pins; the driver bytes and production guard are unchanged. This is a first diagnostic, not native alpha qualification or authorization to rent a machine.

[Hosted preflight job 147544674533](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48085477099/job/147544674533) reproduced the package hash and verified the unpacked manifest. Its genuine reading was `TEMPERATURE_UNAVAILABLE` with 7,077 MiB available. It marked the host ineligible and did not start the app or a model; a changed archive was rejected before extraction. Production inference remains unverified.

## Installed launch verification

[Hosted job 147574194041](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48093767952/job/147574194041) rebuilt the exact package, installed verified bytes, and launched via the installed `scripts/start_local_preview.mjs` rather than the source server. It served the UI assets and model/metrics endpoints, denied a nonconsented cloud request, returned a genuinely model-free local greeting, exited gracefully, and still matched the original manifest after shutdown. It used a disposable profile and no native model. No install artifact was uploaded or distributed.
