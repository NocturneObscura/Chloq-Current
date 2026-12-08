# CHLOQ 8 December 2026 alpha candidate
Private evidence and operator notes. This branch is a localhost Linux software preview, not qualified alpha, not a hosted app, and not the public Community split.

## Exact source and build
Source `b8280798a811ac9e77440c7803a8c113903acef0`, branch `experiment/alpha-defensive-fixes-dec8` in `NocturneObscura/Chloq-Current`. The private [package job](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055808134/job/147440883227) checked out this exact source, produced the [allowlisted preview](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055808134/artifacts/16164782590), verified digests, refused a deliberately altered payload and incomplete install, installed twice and ran the loopback start/Stop drill. An independent download audit verified all 113 delivered files, all three digests, file modes and pinned Git bytes, with no bounded credential-pattern hits. No bundled runtime/model/history and no new shipped file or dependency.
- Outer ZIP: `876a89352cfabe87baae2590064e9bcd6bb870ec90529c6cdf8d587b71b7f808`
- Inner tar.gz: `9a733dd1e21beae7c9f63fb320f2aafd56e8e24a70655d998248710ae020bd33`
- Manifest: `4c813bc8e873aafcac5469c2cce5117e7e478fb358a2a9bc97abb5dd16fc9762`

## Changes and tests
1. Read actual Intel package temperature when Linux declares `x86_pkg_temp`. Keep hottest observed CPU temperature, refuse unreadable enumerated sensor identity and invalid recognized readings. No threshold, synthetic signal, cloud or admission override added. Fixtures went red without detection and fail-closed handling, then passed. The [Linux kernel documents the package temperature driver](https://docs.kernel.org/6.15/driver-api/thermal/x86_pkg_temperature_thermal.html).
2. Model capability UI separates hardware/file checks from runtime identity and launch, pointing to the existing read-only doctor. No extra repetitive executable hashing or bypass.
3. Both ways of closing saved notes now ask before discarding an ordinary draft. Privacy and automatic close still revoke access. Real Chrome verified cancel by click and Space, explicit discard and clean close without a dialog.
- [60 focused tests, real Chrome and source smoke](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055615926/job/147440228135) passed.
- [Full exact-source suite](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055615926/job/147440227576): 1,317/1,317 passed, none failed, skipped or canceled.
- [Runtime syscall trace of the same built archive](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055951430/job/147441387461) passed on hosted Linux. Real Chrome exercise included Local Only mode transitions, keyboard greeting, note save/edit and reopen across reinstall/rollback, clean shutdown. The owned Node process and descendants showed no external IP destinations in traced connect/send calls. Browser requests outside loopback were intercepted; no claim about browser OS traffic, AF_UNIX mediated traffic, native model egress or model Stop.

## Install as private preview
On Linux with Node 18.19+ (reviewed jobs used Node 24), compare the HTTPS-downloaded artifact digests to this trusted receipt. Extract the inner tar into a new private directory, not over a checkout or older install. Preserve packaged modes. In the extracted directory:
```bash
node scripts/verify_local_release.mjs --directory "$PWD" --expected-manifest-sha256 4c813bc8e873aafcac5469c2cce5117e7e478fb358a2a9bc97abb5dd16fc9762
npm start
```
Open the localhost URL printed by the app. Keep app data separate from code and follow the packaged README for optional installation into a fresh directory. Do not put notes, provider keys, or models in the source tree. This packaging qualification does not imply Windows support.

## True alpha gate
Neither previously authorized VM could observe CPU temperature. The clean GitHub Linux runner showed 7,126 MiB available and cgroup v2, only an NVMe sensor, no applicable thermal zone. On the patched Dot VM live CPU temperature and allocatable memory still reported unknown. No alternate authorized host was available. No new genuine CHLOQ inference, live model Stop/cleanup, or same-model baseline comparison can be claimed. The [old warm native reference result](https://github.com/NocturneObscura/Chloq-Current/blob/638d017bde95057f21ba807236452ddd68bf8b8f/experiments/head-to-head/INDEXED_HELDOUT.md) was 3/4, missing the strict boundary despite retrieving the right source. That and the deterministic typed-rule HTTP trial are diagnostics, not cold qualification of this candidate. Do not loosen the new or old guards.

Bring an authorized physical Linux host with genuine CPU telemetry and actual RAM headroom, pin the reviewed model and executable, verify model digests and run read-only doctor from this commit before the ordinary owned-browser path. The doctor itself is diagnostic, and absence from a denylist is not runtime qualification. Start with the cold/warm revised saved note and strict original rule, then the held-out targets already fixed independently. Count misses/timeouts, observe backend egress and native cleanup, and compare direct same-model to normal routing under matched cold-state, context and deadline conditions. Use the [existing native prose runbook](https://github.com/NocturneObscura/Chloq-Current/blob/c8a9ba81/experiments/saved-note-quality/NATIVE_PROSE_GATE.md) and the browser revision-continuity procedure; never imply browser automatically carries forward prior turns after a note revision.

## Commercial/release
[Private free Community review packet](https://github.com/NocturneObscura/Chloq-Current/blob/2205c18f04bec2775cd9436b2c8a64552f22f6b0/experiments/community-review/README.md) prepared. It includes owner-only onboarding, tested recovery limits, six competitors with official sources, a matched benchmark design and optional consent-based feedback. The exact owner-only package exposes readable core JavaScript and is not itself the intended public-free package.

Keep all repos, artifacts, source, weights, data and infrastructure private. No new license without explicit final approval. [Provisional Community / Pro / Enterprise direction](https://github.com/NocturneObscura/Chloq-Current/blob/4d56801bf451cbc4b490995fa3b0a636a0dddab1/experiments/public-source-boundary/COMMERCIAL_DIRECTION.md); no product split performed. Later, audit exact dependency terms, third-party rights, secrets/history, and distribution boundary before any release.
