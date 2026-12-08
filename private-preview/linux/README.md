# Private Linux software preview

Built twice from exact source commit `15a541fef11bd52953f9a10e61a21910b41b2db6`. The two
archives matched byte for byte. The package contains 112 allowlisted source
files plus its manifest. No model weights, native runtime, credentials,
saved notes, or transcripts are bundled. This is not a public release,
qualified AI build, Windows installer, or grant of reuse rights.

- [Source-only Linux archive](chloq-local-preview.tar.gz)
- Archive SHA-256: `27eb1e468de508ca4712031ab69036d650c147dd55b647cb172d7d62234e5046`
- Manifest SHA-256: `8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5`
- Compressed archive size: 225504 bytes

On the Linux VM, Node v24.22.3, all 1,279 final Node tests passed (zero
failures or skips). The archive verified after extraction and installed
into a new directory. The installed launcher served UI assets, refused a
disallowed cloud request, handled a deterministic greeting without an
LLM, and stopped gracefully. A same-length content change was rejected;
a repeat install would not overwrite the existing install. No model was
run. A basic package pattern scan found no matching credential signatures
or workstation-specific home paths after the latest source fix. This is
not historical Git, privacy, or redistribution clearance.

To try it later, use Linux with Node 18.19+ and follow the packaged README:
verify the archive against the above SHA-256, extract into a new private
directory while preserving file permissions, then use the explicit
expected manifest hash with the bundled verifier before running `npm start`.
Do not overlay an existing installation or expose the loopback app publicly.

Windows qualification (including controller death), real-model routing
and ordinary saved-note accuracy, Windows application packaging, and final
rights/privacy review remain open. See the
[release gate](../../WINDOWS_RELEASE_GATE.md) and the
[native Windows controller-death test instructions](https://github.com/NocturneObscura/Chloq-Current/blob/eac656ab7da5383a5b0fd6c5256efca7d53de9c0/experiments/windows-job/OWNER_DEATH_TEST.md).
