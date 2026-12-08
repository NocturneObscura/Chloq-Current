# Private alpha repair integration

Private integration of the separately tested [exact-once saved-note fix](https://github.com/NocturneObscura/Chloq-Current/blob/3b9b1481778f468b90ff331afb0a6460cc11120e/experiments/saved-note-single-turn/README.md) and the [managed Node interpreter fix](https://github.com/NocturneObscura/Chloq-Current/blob/38b1fa3a02e70c40497b294be4a6dc5ed45ff491/experiments/managed-node-path/README.md) on the established combined candidate. Existing app settings, runtime identity controls, privacy, old repository, and licence decisions are unchanged. No artifact or Git history is published. The earlier physical kit targets its earlier exact source. The validator next to this document is separately pinned to the repaired candidate; do not mix archives.

Exact-source full regression, targeted app/ownership checks, verified clean install and model-free launch are separate from native production inference and unseen saved-note prose acceptance. Alpha remains on hold.

## Installed package verification and physical kit

[Hosted job 147596994811](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48100156568/job/147596994811) ran 14 focused tests (all passed), covering saved-note HTTP, the Node interpreter and dummy owned startup. It verified the package, installed it fresh, ran it via its supported Linux launcher, observed cloud denial and graceful exit, and verified it again. No model or native engine was used. The separate full suite runs in the same workflow.

Check out exact app source `6c15af8a6c3f1c4b5a1f4ff4e644408beb0caedb` in one private checkout and this validation kit in another. Build the private preview locally with `node scripts/build_local_release.mjs --out /absolute/new-package-directory`. Expected archive SHA-256: `9c8ec44a46ec58beaf85abd7cb8b45ed371d6b103199439b332608d5833e76e5`. Expected manifest SHA-256: `0a9451f7b68490613b0cf43480895c90e7311ee6c3023359a4bb8e9cf137f20e`.

From the kit checkout use `node experiments/alpha-integrated-repairs/validate.mjs /absolute/new-package-directory/chloq-local-preview.tar.gz`. The original driver and safety gates are unchanged; only the source and archive hashes changed. The read-only run does not qualify native inference. For optional native use, [review the existing hardware/runtime requirements](https://github.com/NocturneObscura/Chloq-Current/blob/8cfe9fc119112ceb184e2b79d72cf2954de9f1c2/experiments/combined-private-candidate/README.md#physical-check-on-this-exact-source), using this validator, not the older one. No approved physical runtime or host is assumed.
