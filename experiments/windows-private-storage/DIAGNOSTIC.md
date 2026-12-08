# Private Windows storage diagnostic (not an app adapter)

**Scope:** Fixed synthetic records in a fresh per-run directory only. Keep existing project-memory publication disabled on Windows. Do not run as administrator, inspect a real project, or invoke a volume flush. The tests must not run against a primary filesystem volume intended for power-loss testing.

## Probe shape
1. Resolve the current user's LocalAppData via SHGetKnownFolderPath. Open and retain the verified
   plain LocalAppData directory; refuse a redirect/UNC path, a reparse/junction component, nonlocal or
   non-NTFS storage, or missing native identity. Create a unique scratch child with an explicit,
   restrictive protected DACL supplied at creation, not inherited or repaired after writing.
2. Reuse the independently demonstrated Windows ACL fixture shape: current token's user SID as owner,
   explicit allowlist of trustees/masks, no inherited or NULL DACL, exact retained root and file
   FILE_ID_INFO, refusal of unexpected hardlinks/reparse points, and non-inheritable handles. Inspect owner
   and DACL through GetSecurityInfo on each retained object. Check expected identities before/after
   name operations; no strings or console receipts containing user data, SID, or paths. A privileged
   actor or another process running as the same user is not excluded by a user SID ACL.
3. Seed one fixed old record. Write one bounded test record with a generation, length and digest to a
   same-directory CREATE_NEW stage with a restrictive descriptor and FILE_FLAG_WRITE_THROUGH. Verify
   file identity/type/ACL before bytes, complete WriteFile, then successful FlushFileBuffers on the
   write handle. Refuse cross-volume fallback. Publication candidate: one same-volume
   MoveFileExW(stage, final, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH), without COPY_ALLOWED.
   Stop on any unsupported path or error; distinguish pre-publication refusal from possible publication.
4. Reopen by final name and verify that exact stage file ID, expected protected ACL/owner and exact
   synthetic record. Check that prepublication observers saw only valid old state, and after the
   operation new observers see the complete new record (not a short read, temporary plaintext
   copy, or clobbered collision). This only proves normal process-visible publication.
5. Add exact parent-owned child barriers for before/after file flush, before/after move returns and before
   receipt. Kill only the exact fixture child by retained handle after the requested barrier; then a
   separate recovery observer reads the synthetic directory. Require old or complete new states at
   applicable boundaries, known/unknown classification after potential publication, no silent removal
   of stage/lock evidence, and no fallback/torn success. Ordinary user x64 and Arm64 should both pass.

## What proceeding requires
Field success doesn't qualify Windows project memory. Current implementation also publishes allocator
metadata and record/tombstone state in separate steps, creates a root/ancestor namespace, binds recall
ownership and deletes mutation locks with directory synchronization. A complete adapter must preserve
revision monotonicity, orphan/uncertain recovery, and invalidation semantics across those operations;
a single successful file replacement cannot stand for the protocol. An eventual stable-slot/journal
design can reduce dependence on per-write rename once provisioning is qualified, but still needs
independent durable generation/recovery evidence and must not resurrect a stale acknowledged note.

Process termination leaves the OS and storage stack alive. It cannot establish OS-crash/power-loss
survival, including directory/ancestor metadata persistence (new names, replacement, lock deletion),
write ordering, acknowledged-state survival and storage firmware honoring flushes. Plan separate
destructive fault injection on an isolated disposable NTFS test volume/VM, with independently captured
phase and acknowledgments and repeat verification on representative physical hardware. Leave the
production gate disabled unless that evidence meets CHLOQ's required durability contract. Node
0666/EPERM, a default DACL, forced success, an admin-only volume flush, or ordinary reboot are not
substitutes.

## Microsoft contracts
- [File Security and Access Rights](https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights)
- [GetSecurityInfo](https://learn.microsoft.com/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo)
- [FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers)
- [MoveFileExW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw) (the documented write-through flush detail speaks to copy/delete)
- [ReplaceFileW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew) (REPLACEFILE_WRITE_THROUGH unsupported)
