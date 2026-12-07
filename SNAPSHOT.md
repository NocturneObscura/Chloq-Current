# CHLOQ source snapshot

The CHLOQ files in the initial snapshot come from commit [`40656b4`](https://github.com/NocturneObscura/Chloq/tree/40656b4fef6e997ff7817e7b71b3db01870984b8) on `development/codex-live`. This repository is independent; new work here does not change that branch.

Included: the canonical app, development scripts, automated tests and fixtures, and selected documentation. Excluded: old mirrors, backup/archive branches, chat transcripts, model weights, runtime binaries, credentials, and historical experiment outputs. Older links in unchanged documentation may refer to material in the original repository.

Start with `README.md` and `npm run doctor -- --profile app`. This is a source snapshot, not a qualified private alpha. A clean Linux software smoke passed; the unmodified baseline test suite stopped at its effective-RAM assertion in this environment. This was not native-inference or Windows qualification.
