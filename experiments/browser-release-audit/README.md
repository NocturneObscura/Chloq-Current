# Browser preview: exact distribution boundary

The private Linux software preview [Actions artifact 16154882102](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48032909387/artifacts/16154882102) was audited independently after downloading the exact release ZIP. Both archive digests, the release manifest, tar file modes and every delivered byte checked out. All 112 static payload entries map to the pinned Git tree; the remaining package.json is the documented generated launcher metadata. The archive contains 113 files plus its manifest, no executable/native runtime or model weights, no repository history, and no user data categories in the file allowlist. The limited credential/private-path shape scans were clear; these are not comprehensive clearance or proof of authorship.

## What remains before distribution

- Broad public Git history is outside this audit. Keep the development repository private; it is not the distribution artifact. Keep original backups separate.
- The browser receives readable frontend assets, and anyone given the Node bundle receives readable backend JavaScript too. Readability and permission to reuse are distinct. A local Node app does not inherit hosting authentication or isolation from a frontend host. The current backend is loopback-only and not an Internet service.
- The runtime and models are external; any later distribution that bundles them needs a new component/license review. Confirm who owns or can distribute the exact CHLOQ material and preserve applicable third-party terms. The previously drafted no-reuse copyright notice is not active terms or clearance to publish.
- A private software preview is usable now; a public proof page, without application code or data, would be an optional separate deliverable, not a release of the real app. The real app still needs the live model acceptance gate.

See [GitHub's licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository) for the platform's distinction between software licensing and public view/fork rights. No license or repository visibility was changed.
