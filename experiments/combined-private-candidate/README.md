# Combined private candidate

The private [reviewed browser candidate](https://github.com/NocturneObscura/Chloq-Current/commit/b8280798a811ac9e77440c7803a8c113903acef0) and [opt-in typed quantity experiment](https://github.com/NocturneObscura/Chloq-Current/commit/fc0f97d4afffcbc2ae112c8805e9559a486d1876) developed from separate branches. This combines their verified changed files and reconciles only the overlap in source fingerprints. It does not change the current downloadable private browser preview or make a release. The typed quantity and mass routes remain opt-in, do not interpret prose and do not qualify native inference or thermal behavior. No app configuration defaults, distribution visibility, or licenses were changed. The original repository remains untouched.

The exact combined source is tested on a clean hosted Linux checkout using the existing full source suite and no-model app smoke. Prior real Chrome evidence was collected on the browser parent, not re-run as part of this combined CI. No external distribution is approved.

## Verification receipt

[Hosted Ubuntu 24.04 job 147531087639](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48081669233/job/147531087639) checked out `e7c1f5032ec0b327ee01a92699a85439585c0a81` and passed on December 8, 2026 at 8:05 PM IST. `npm test` reported 1,336 passed, zero failed, zero cancelled, zero skipped. Documentation fingerprints passed. `npm run check:web` served the browser assets, denied a cloud request in Local Only mode and shut down gracefully. It did not start a native model or run a real Chrome session on this commit.

**Alpha hold:** exact software integration passed; native inference under production thermal controls and ordinary saved-note reasoning on unseen cases remain open. See the [physical validation kit](https://github.com/NocturneObscura/Chloq-Current/blob/8fd5bc730a79460610ac9e2b6f7b1210c797a7cb/experiments/physical-validation/README.md) and [native prose acceptance plan](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba81/experiments/saved-note-quality/NATIVE_PROSE_GATE.md). No change to release scope or licensing.
