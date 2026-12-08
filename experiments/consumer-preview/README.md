# Clean Windows 11 x64 preview check

**Prepared, not yet run on a qualifying computer.** The latest
[private preview](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48015131782/artifacts/16147112238)
already passed two hosted Server x64 cycles and two hosted Windows 11 Arm
emulation cycles. Those machines do not substitute for this check.

Use a genuine Windows 11 x64 client, a fresh dedicated standard-user profile,
and no externally installed Node. Use the ordinary Windows PowerShell 5.1
console, not an elevated console. Extract the exact private artifact into a
new local directory and keep this script beside the matching Git checkout's
`experiments/windows-software-preview` folder. From the pinned checkout:

```powershell
.\experiments\consumer-preview\Verify-ConsumerPreview.ps1 -ArtifactDirectory 'C:\path\to\extracted\artifact' -FreshStandardProfileWithoutNode
```

The switch is the operator's fresh/Node-free attestation; the script detects
Node on PATH and in common locations, not every possible installation. It
refuses hosted/Server/Arm or administrator identities, checks the verifier and
artifact hashes, requires a deliberate wrong digest to refuse, then runs two
local launch/Stop/cleanup cycles. This disposable preview is unsigned, has no
native inference, and refuses note/key saves. If Windows blocks the script or
EXE, preserve the refusal and report it; do not change security policies to
force a pass. No personal input or existing app storage is needed.

Artifact retention is one day. If it expires, reproduce the pinned private
build recipe at `1a7d7857e6c9ecd59403daaa06618ef852c183fa` against exact
source `218a104113d4078a95f716d14a9836e7ca0785b2`. Do not substitute a
different executable for the pinned hash silently. The consumer receipt is
software-only evidence, not native inference, durable storage, or release
approval.
