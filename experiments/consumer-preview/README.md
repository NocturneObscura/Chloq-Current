# Clean Windows 11 x64 preview check

**Prepared, not yet run on a qualifying computer.** The latest
[private preview](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48024301848/artifacts/16150433685)
already passed two hosted Server x64 cycles and two hosted Windows 11 Arm
emulation cycles. Those machines do not substitute for this check.

Use a genuine Windows 11 x64 client, a fresh dedicated standard-user profile,
and no externally installed Node. Use the ordinary Windows PowerShell 5.1
console, not an elevated console. Extract the exact private artifact into a
new local directory and keep this script beside the same checkout's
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

Artifact retention is one day (until 14:26 IST on 9 December 2026). If it expires, reproduce the pinned private
build recipe at `22799188ac00604b436e48feb4094877d975bd43` against exact
source `4030320559adae2728aa9876a4f15b973ded06d4`. Do not substitute a
different executable for the pinned hash silently. The consumer receipt is
software-only evidence, not native inference, durable storage, or release
approval.
