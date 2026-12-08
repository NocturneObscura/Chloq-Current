# Windows packaging and public exposure preflight (private)

**Not an app executable, native test pass, notice approval, or publication
clearance.** Linux VM checks, Dec 8, 2026 (IST). Source commit
`15a541fef11bd52953f9a10e61a21910b41b2db6`; private preview receipt
`9b89db0bfda0e20412cd5c566251a259f8e5ed55`.

## What an actual archive contains

Verified archive SHA-256
`27eb1e468de508ca4712031ab69036d650c147dd55b647cb172d7d62234e5046`
and expected manifest SHA-256
`8b09c017e09ec78aabef59a72d9d6b201895b7fe1af1cc94439b8bb16ea04cc5`.
The tar contains exactly the 112 approved source entries and one manifest
as regular files; file bytes match the verified extracted payload.
No package install dependencies, bundled Node, llama.cpp, models, binary
assets, Git metadata, note stores or logs. A limited source pattern scan
found no known credential signatures or user home paths and no passive
external frontend asset references. This does not prove source authorship,
all data safety, or no outbound code: the configured providers remain.
The current artifact is private Linux source only.

The private repository exposes only private visibility now and contains
10 heads, including diagnostics and a private preview. Earlier review
found personal metadata in commit history. Do not flip this whole
repository public. Review only a freshly defined deliverable; retain all
private branches and originals. [GitHub's published terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)
provide viewing and forking rights inside GitHub for public repositories,
even if the repository has no permissive license. If the goal is public
downloads with private source, choose a separate binary-only channel after
qualification and rights review. This is not a license grant or legal advice.

## Candidate runtime and bounded build proof

[Official Node v24.22.3 ZIP](https://nodejs.org/en/download/archive/v24.22.3)
matched its upstream checksum list:
`e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f`.
The extracted x86-64 PE Node executable also matched the upstream digest:
`86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6`.
LICENSE from that ZIP is 160,555 bytes; SHA-256
`ed34dd8e3f0a78dbaf00d0444ce8e285b015b765379c2e17880455f70370f8e9`.
The checksum list was read over release HTTPS; no separate signing-key
verification or Windows Authenticode verification was performed. Recheck
the current security-supported version, authenticity and full notices of
the final selected Node build before packaging.

Using Linux Node v24.22.3, the inert bootstrap compile below produced two
identical 160,850-byte [SEA preparation blobs](https://nodejs.org/download/release/v24.22.3/docs/api/single-executable-applications.html),
SHA-256 `e5e895fa706e3f75dd4498600571c88ccb12f2915dc19bc461f894c0eaa53017`.
Both snapshot and code cache were disabled for this target-independent
check. No injection or runtime execution was attempted. The exact Windows
PE, license bytes and generated blob are not committed. To reproduce
preparation, copy the verified ZIP's LICENSE to `verified-LICENSE`, copy
`preflight.cjs` beside it, and run the pinned Node binary:

```sh
printf '%s\n' '{"main":"preflight.cjs","output":"preflight.blob","disableExperimentalSEAWarning":true,"useSnapshot":false,"useCodeCache":false,"assets":{"node-notices":"verified-LICENSE"}}' > sea.json
node --experimental-sea-config sea.json
sha256sum preflight.blob
```

## Minimum remaining packaging and rights checks

1. Leave the existing Linux runtime guard untouched. The app presently
   rejects native process launch/termination on Windows. Qualify the
   Windows ownership path with native tests before making a build available.
2. Adapt the entrypoint and assets on purpose. The preview launcher runs
   a doctor script via `process.execPath`, and server/config discovery
   relies on disk paths derived from `import.meta.url`. Wrapping the
   current entrypoint into a single blob as-is is not a verified package.
   Ensure the executable never recursively starts a second app when
   checking prerequisites. Keep memory and credentials outside the install.
3. Pin an exact Windows build architecture and component set. Initially
   exclude model weights. If distributing Node or llama.cpp, collect their
   exact pinned upstream notices and include required notices from all
   bundled components. Do not infer model redistribution permission from
   a registry name or checksum. Record provenance, a final manifest,
   hashes, tested Windows version and signing status.
4. Run the actual app on fresh Windows without Node preinstalled: launch
   with no installed model, reject missing or altered required assets,
   serve UI on loopback, validate refusal of unauthorized outbound calls,
   then test native startup/Stop/descendants/restart separately on qualified
   hardware. Stop if any required gate is unverified.
