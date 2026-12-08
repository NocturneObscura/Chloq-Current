# Read first: private CHLOQ Windows software preview

This is a test-only, unsigned Windows x64 executable, not an installer or an alpha release. Node is embedded. The Linux README staged inside the program describes the inner source payload; its tar, Node and npm instructions do not apply to this executable.

1. Get the [pinned private Actions artifact](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48024301848/artifacts/16150433685) and extract it into a fresh local directory. It contains the EXE and release-manifest.json. Keep both files. The artifact expires at 14:26 IST on December 9, 2026. The exact EXE and manifest hashes are recorded in [the audit receipt](receipt.json).
2. Use the [pinned test kit](../consumer-preview/README.md) from this same source checkout to run the supervised preview on a dedicated Windows 11 x64 standard-user profile. Do not double-click, use elevation, or change Windows security policy if the system refuses the unsigned artifact. The test driver starts the shell explicitly and sends its exact one-byte Stop control over a private pipe; typing S then Enter in a console is not an equivalent test.
3. No real inference, persistent project-note saves, or provider-key saves are enabled. The app listens only on loopback. Do not use private inputs or existing data in the verification fixture.

[Node's complete bundled notices](NODE-NOTICES.txt) are reproduced here byte for byte from the verified artifact. The executable can also emit them without launching the app using its `--node-notices` option. These upstream notices do not license CHLOQ's own code.

This guide and notice are private companion files. The original executable, manifest, and Actions archive have not changed. A public distribution is not approved.
