# Explicit project records

Reviewed: 2026-11-03. Records are an enabling continuity feature, not a claim of
model-backed recall. No automatic transcript archive, model-written trusted facts,
Obsidian application integration or sleep-time consolidation is implemented.
The panel offers explicit whole-note selection for chat using bounded snapshots
and interaction-wide local-only policy. Byte fit and software flows are verified
separately from model recall, native template fit and hardware qualification.

## Commands and consent

The Project notes panel starts closed/unloaded on every page load. Choose a
project and explicitly open its saved notes to list them. Save requires a note,
copied source and approval; acknowledgement follows the returned durable revision.
You can inspect/edit/delete records and their inert source/hash assertions. An
optional supplied source hash is displayed as unverified and preserved in edits.
Saved notes are never selected automatically. Check whole notes explicitly to
use them in a new local-only conversation. The persistent badge identifies project,
revision and count; a completed answer separately identifies the supplied note/source
IDs without claiming the model used/cited them correctly. Closing records hides
bodies/drafts but retains this metadata-only selection. Reload starts unselected.

Collapsing the disclosure, unchecking Open or changing privacy
closes the controller, aborts transport, clears drafts/displayed records and
invalidates late replies. Closing the disclosure or unchecking Open saved notes prompts before
discarding an ordinary unsaved draft. Cancel leaves the draft and the open
state intact. Privacy and other
programmatic resets never wait for confirmation. Expanding or leaving private does not automatically
reload. Closing hides existing retained records; the explicitly confirmed
Forget project action deletes them through `/disable`. A previously committed
normal save is not undone by aborting its acknowledgement.

Project changes from either manual entry or the saved-project chooser refuse
while a draft/edit/source capture or note operation is active. Refusal preserves
fields, approval, selection and the current project. Save or deliberately choose
New note before switching; the same project is a no-op. An accepted pristine
change closes the old records and requires another explicit Open.

[projectMemory.js](../frontend/projectMemory.js) owns the bounded state/lifetime;
[projectMemoryPanel.js](../frontend/projectMemoryPanel.js) renders plain text and
wires the actual conversation privacy hook. No browser storage cache is added.

Find in loaded notes and sources filters the current explicitly loaded list.
Separate words must all match, ignoring case, across note text and source
label/reference/excerpt. It makes no request and does not select notes for chat.
Selected notes hidden by Find stay active; the result status says how many. Clear
restores the list. Queries are temporary, limited to256 UTF16 units, and clear when
you close notes, change project or change privacy. Busy/error states disable Find.
This is literal list navigation, not automatic memory retrieval or source checking.

The project-scoped POST commands `/api/project-memory/list`, `/save`, `/delete`
and `/disable` require `projectId` and explicit `enabled:true`.
Project IDs match `[a-z][a-z0-9_-]{0,47}`. Optional `privateMode`/`privacyToken`
retain existing sticky/private semantics; unknown or expired tokens refuse.
Tokens, notes and revisions do not belong in URLs. Wrong methods return405
(the existing global OPTIONS preflight returns204);
query strings/unknown suffixes return404. Maximum request body is8192raw bytes;
UTF8 is decoded once, strictly, after bounded chunk collection.

Save/delete/disable require `expectedRevision`: null for creating a new project,
otherwise the exact current opaque revision. Save also requires
`note:{text,approved:true,source:{label,excerpt,reference?,assertedSha256?},id?}`.
The optional note ID is edit-only; new IDs are assigned by the store. Delete
requires `noteId`. Unknown fields/aliases refuse. Success is
`{ok:true,project:{projectId,enabled,revision,notes},selectionSizing}`;
`selectionSizing` is null for a disabled project or content-free exact
`{maxContextBytes:1024,baseBytes,notes:[{id,bytes}]}`. Combined whole-reference
bytes equal baseBytes plus selected note bytes and the intervening commas.
These are byte eligibility counts, not token/model availability. Errors contain a fixed
`{ok:false,error}` code. Stale writes return409 without automatic rebase/retry.
Listing a missing project returns disabled/null/empty and creates no directory.
An enabled empty generation remains after last-note deletion. Disable deletes
the current project's retained note/source content and returns disabled/null/empty.

## Explicit saved-project discovery — 2026-11-14

Show saved projects requests POST `/api/project-memory/catalog` with exactly
`{enabled:true}` and optional existing `privateMode`/`privacyToken` fields. It does
not accept a project ID, path, filter or output selector. Private/sticky/unknown or
expired tokens refuse before the store factory. Success is exactly
`{ok:true,projects:["garden-renovation","harbor-demo"]}`: sorted unique canonical
IDs, maximum16 and1024 serialized UTF8 bytes. This is informational; no project
revision, note/source content, count, path or execution authority is returned.

The existing catalog internally reads and validates complete local saved records,
including copied sources. The UI discloses that local records are checked; this
is not a promise that only filenames are read. A missing root returns an empty
list without creating it. An enabled zero-note generation is listed; forgotten
projects are absent. Unrelated corruption, unsafe entries, foreign recall owners,
locks/stages and I/O errors fail the complete listing and preserve existing data.
Normal queue/lease/integrity rules remain; no separate ID index or repair is added.

The list has separate transient UI state. Show/refresh never opens notes, changes
a draft/approval/selection or chooses the first project. Choose a name, then use
Open explicitly; names are not added to chat. Fetch and whole response body have
a15-second client deadline and1024-byte raw body bound. Unknown/extra schema,
duplicates, invalid/order/size violations refuse whole. Clear, panel close, private
entry and accepted project changes revoke the list and late publication. Startup,
panel expansion, private exit and saves do not automatically discover projects.
No localStorage/sessionStorage or recent-project archive is created.

The same-root queue coordinates this process only. Full synchronous directory
inventory/validation cannot be preempted by HTTP cancellation and is not a hard
OS memory/time bound against hostile filesystem state. Existing dedicated-root
and owning-account threat-model limitations remain.

## Compact execution content

Reviewed: 2026-11-03, following the post-delivery usability audit. Chat receives
whole approved note text and every copied source excerpt that differs from it.
Only exact string duplicates are omitted; there is no summarization, Unicode
normalization or clipping. Execution notes contain `{id,text,source:{id,excerpt?}}`.
Full labels, references, hashes, assertions and stored revision metadata remain
unchanged in the durable record and inspectable source UI. They are not included
in model input. A question about omitted citation metadata may require the user
to supply that information explicitly; source IDs are not evidence of truth.

The immutable cache retains this execution projection under the same original
project/revision/interaction authority. Any publication still revokes it, even
if only a source label changes. Formatter, cache and per-note sizing share one
projection helper. The 1024-byte reference, 4096-byte cache envelope, entry and
aggregate limits remain unchanged. This makes ordinary notes usable without
moving omitted archival metadata into a second cache-size bottleneck. Large or
escaped text can still exceed the reference cap and is refused whole. Exact byte
fit remains separate from native token capacity and actual answer quality.

## Privacy and sources

[projectMemoryPrivacy.js](../backend/projectMemoryPrivacy.js) is a pure guard:
strict envelope, existing async-local private scope, flags/tokens and every
accepted new textual note/source field are checked before the store factory,
memory filesystem access, retained-content hashing or telemetry. Private memory
commands refuse. Deliberately copied private text with all markers/provenance
removed cannot reliably be classified; this feature does not invent a classifier.

[projectMemoryCommands.js](../backend/projectMemoryCommands.js) lazily obtains the
store only after the guard succeeds. Records commands do not claim planned task
IDs, reserve native capacity, resolve credentials or invoke models/search/providers.
Existing Host/Origin/CSP/no-store controls remain. Loopback is not authentication
against another process running as the same user.

All v1 records have server-owned `policy:'local_only'` and `approved:true`.
Source excerpts are copied at explicit save; `excerptSha256` establishes byte
identity only. A supplied reference/asserted hash is an unverified assertion,
not factual truth, authorship or authorization. URLs, paths, instructions and
markup are inert reference data and must be rendered as text. No source resolver
automatically opens them. Edit replaces current text/source; deleted/superseded
text is not retained in a history archive. No forensic secure-erasure promise.

## Disk layout and bounds

[projectMemoryStore.js](../backend/projectMemoryStore.js) defaults to
`~/.local/share/chloq/project-memory`. Set `CHLOQ_PROJECT_MEMORY_DIR` to an absolute
dedicated data directory to override it. Source/Git/credential-directory overlap,
symlink roots/components/entries, hard-linked/nonregular files, unknown files,
unsafe modes and corrupt schemas refuse. No credential contents are read to
establish these exclusions. Supported Linux directories/files use0700/0600.
These checks assume an uncompromised owning account; they are not an openat
sandbox against malicious concurrent ancestor replacement.

Limits apply together:16projects,32notes/project,2KiB serialized complete note,
64KiB complete project generation,32KiB allocator,128content-free tombstones,
one64KiB stage,32pending same-root operations and2MiB actual retained files.
Text/excerpt are each at most1024UTF8 bytes, label128 and reference256; JSON/IDs/
hash overhead also counts. Some otherwise valid fields cannot fit together.
Records are refused whole, never silently shortened. Bytes are not token capacity.

Each current generation is `project-<slug>.json`; `store.json` retains a random
epoch and safe monotonic global high water. Allocation is durable before any
dependent generation publication; gaps after failure are safe. Every retained
identity must belong to the epoch and precede high water. A present malformed
allocator, even null/false in a metadata-only root, refuses rather than resets.
Successful IDs/revisions are not reused across ordinary restart, delete, disable,
recreation or tombstone pruning. Restoring an old backup requires a separately
reviewed identity policy; malicious whole-store rollback is outside this claim.

Mutations serialize and compare revisions inside a bounded same-root queue and
exclusive `.mutation-lock`. Staging is exclusive0600, file-fsynced, renamed and
directory-fsynced. Newly created parent entries are fsynced before publication;
an allocator-free setup retry also confirms the hierarchy. A prepublication
failure preserves the prior generation. Metadata may advance without a project
write; that burns a sequence rather than reuses one.

## Explicit execution API (2026-11-03)

Normal POST `/api/orchestrate` may include exactly
`projectMemory:{enabled:true,projectId,revision,noteIds}`. Selection is nonempty,
unique, whole approved notes at the current revision; at most32 IDs. Raw note,
policy override and standalone memory references refuse. Private/sticky-token,
simulation and image selections refuse before storage. A valid stored2KiB note
may exceed the1KiB complete printed reference; overflow returns413
`MEMORY_CONTEXT_TOO_LARGE`, never truncated or silently ignored.

Plan `metadata.project_memory` describes snapshot/project/revision/source/note
IDs, local-only policy and byte counts. Strict `{handle,scope}` interaction
identity stays separate. Workers use that original interaction/issued task and
may echo `memoryReference:{snapshotId}`; omission retains the requirement,
mismatch refuses. Answer `project_memory` reports the same descriptor. Neither
response contains the cached note body. Failed planning returns a fixed local
refusal and cancels/releases its unpublished snapshot. It does not build a cloud
plan, lower task difficulty or grant a new deadline.

Memory-bound graph/tool shortcuts, external query/search, credentials and cloud
primary/fallback paths refuse before dispatch. A model-omitted greeting uses the
context-aware worker rather than a canned answer. Mutations revoke/cancel before
acknowledgement; already dispatched or transmitted input cannot be retracted.
The original interaction clock,900MiB floor,85°C ceiling, native ledger and
uncertain-cleanup holds remain unchanged. Native shutdown is attempted even
when memory ownership cleanup fails; an unconfirmed native shutdown retains its
stay-alive hold, while a memory-only cleanup failure returns nonzero with fixed
diagnostic and retained ownership evidence.

The browser enforces this selected conversation policy: changing/removing its
selection, changing project/privacy or mutating its selected project synchronously
cancels active work and clears volatile history, answers, drafts and images.
Closing only the notes panel keeps selection metadata and local-only history.
Plan/worker descriptors must match IDs/source/revision/policy and per-turn snapshot;
selected worker payloads omit the cloud key. Finished selected interactions are
cancelled to release owned snapshots; the next turn uses a fresh interaction.
Late output/errors/finally cannot affect a newer conversation. A late first private
plan is cancelled with its returned old token, never the new mode's credentials.
Intentional copying with stripped provenance is not detected by this boundary.

## Failure and recovery

An explicit preservation command is available (reviewed2026-11-05):

```bash
node scripts/preserve_project_memory.mjs --source-dir /absolute/project-memory --project example-project --destination-dir /absolute/new-private-copy
```

This makes another persistent copy containing that project's approved note and
source text. Deleting/forgetting the source later does not delete the copy. Use
only an explicitly chosen normal project and a new destination outside source,
Git, credential and model roots. Parent directories must already exist and have
no symlink components. The destination is0700 and its `preserved-project.json`
is0600. The receipt contains status/counts, never note text or source paths.

Choose a dedicated location outside every working memory store. The command
protects selected/configured/default roots and refuses ancestor store/recovery
markers without opening their contents, so a nested copy cannot disable another
recognized store's strict catalog. Unknown project-only orphan directories and
concurrent creation of an unregistered empty store are not globally discoverable.

The command can preserve validated committed records beside an abandoned or
live recall-owner marker without reading its body or making a death claim.
It refuses stages/mutation locks, invalid committed records and source drift;
it does not repair records, replay staging or remove ownership evidence. A
missing project is not recreated. The original store remains blocked where it
was blocked. The export retains exact strings/IDs/source/local-only assertions,
with only informational source schema/epoch/high-water; no other projects'
tombstones, snapshots or execution tokens are copied.

The output is an inert point-in-time preservation envelope, not an active store,
restored restart or model input. Do not point CHLOQ's memory root at it or rename
it into an active store. Historical import with fresh identity and an explicit
deletion policy is a separate command below. New source edits after capture do not update the copy. A
`MEMORY_EXPORT_INCOMPLETE` result may leave partial or already published output
in the new destination; keep it for review and do not interpret it as success,
rollback or permission to retry into the same folder. Source files are unchanged.

### Import a deliberately reviewed historical project

Reviewed2026-11-06: importing creates a new independent historical copy. It can
reintroduce facts that were corrected or deleted after the export. It does not
merge with, repair, replace or unblock the original store. Deleting or forgetting
the imported project later does not erase the original or its exported copies.
The export's `approved:true` is historical data, never new consent. Review the
chosen file/project locally, then independently obtain its raw-file SHA256:

```bash
sha256sum /absolute/preserved/preserved-project.json
node scripts/import_project_memory.mjs --input /absolute/preserved/preserved-project.json --project example-project --approved-sha256 SHA256_YOU_REVIEWED --approve-historical-copy --destination-dir /absolute/new-private-container
```

Both the supplied hash and explicit historical-copy flag are mandatory. The CLI
does not calculate approval for you or infer it from the file. A hash identifies
the chosen bytes; it does not authenticate authorship or prove the facts. Input
must be a bounded private regular file, with no alias/hardlink and supported
UTF8/JSON/project schema. References remain inert strings; no source is fetched.
One nonempty project is supported. Empty projects refuse without inventing notes.

The new destination and its parent must satisfy the preservation path policy.
The parent must already exist. Place it outside working stores, source/Git,
credentials/models and the input export's entire containing directory. This
conservative policy means a loose export in Downloads cannot be imported into
another folder inside Downloads; choose a separate dedicated parent instead.
The container/root directories are0700; records and transient markers are0600.
The original/export are unchanged. Note/source strings and supplied assertions
are preserved exactly, while all epoch/note/source/revision identities are new.

Only `IMPORTED` acknowledges the complete usable `new-private-container/records`
root. Temporary generated staging is cleaned only after complete durable final
publication and verification. No configuration, app start or note selection is
automatic. After a normal owned clean shutdown and normal app prerequisites,
explicitly set `CHLOQ_PROJECT_MEMORY_DIR` to that `records` directory for your
usual startup, then open the chosen project and select notes deliberately. This
does not clear native holds or qualify inference. Do not start a second app
generation while earlier native cleanup is unconfirmed.

`MEMORY_IMPORT_INCOMPLETE` can leave `.unfinished-records` with partial/full
copied data, blocked final `records/.stage`, or complete-but-uncertain final
records after marker release. Cleanup failure can retain another generated copy;
deleting final records does not delete it. Do not treat the failure as success,
reinsert/remove guards, retry into the existing container or assume rollback.
Keep it for review; no original, unknown replacement or final record is erased
to force a successful result. Missing approval, invalid input/hash and empty
project refusal occur before destination creation.

The internal snapshot manager uses the interaction's original status/signal,
with64snapshots/4KiB each/256KiB total and a separate1KiB whole printed-reference
cap. It never evicts live snapshots or refreshes their deadline. A fixed reference
binds once to a normal interaction before publication and remains required after
disposal. A worker cannot replace it with text/project/policy or omit it to become
memory-free. Same-project publication (including uncertain outcome) synchronously
revokes content and cancels original authorities before acknowledgement; pending
selection checks mutation generation around its awaited read.

The optional store writer lease creates `.recall-owner` with ownPID/start/boot/
random nonce, max512bytes, private modes and exact owned-inode/stat checks. It
allows queued operations through the same store instance, while other instances
refuse. It is separate from native capacity/process ownership. Up to64cache leases
release serially; one of32pending queue slots is reserved for owned cleanup,
leaving at most31ordinary admissions. Cleanup failure blocks new recall and
preserves evidence; no stale-owner takeover is provided. The server shares this observer/store/cache with the record commands and
selected orchestration/worker routes. Records-only use does not acquire this lease.

The separate execution foundation in
[projectMemoryContext.js](../backend/projectMemoryContext.js) can carry a validated
normal local-only reference under an opaque capability and veto all current
provider/search adapters. The gateway/native path now injects the same complete selected reference
before template/token probing, freezes/binds prepared turns, requires owned
log-disabled native execution and rechecks currentness at dispatch/publication.
The exact-target fetch defense is installed globally. The browser retains only selection IDs/revision/source IDs and byte counts
after records close; it does not persist them across reload. No private
mode substitution, model promotion or cloud-permission relaxation is implied.

`MEMORY_COMMIT_UNCERTAIN` means rename/unlink or cleanup may have occurred before
a durability failure. Never promise rollback or automatically repeat a mutation;
reload/reconcile when the store is otherwise valid. An interrupted operation's
lock/stage causes a fixed busy/recovery refusal. Ordinary reload cannot clear it.
No age/PID-based reaper, broad cleanup or automatic reset is implemented.
Reviewed crash recovery tooling remains a release gate. A normal clean restart
preserves and validates current records without a retained lock.

Tests cover record/source/revision restart, concurrent conflicts, removal and
nonreuse, quotas, unsafe/corrupt paths, injected disk/durability failures, private
zero-factory ordering, token expiry and real HTTP restart/UTF8/refusal flows.
The frozen20public scenario groups in
[project-memory-cases.json](../tests/fixtures/project-memory-cases.json) also cover
later UI/snapshot/model gates; their existence does not imply all20are complete.


## Explicit drafts from inspected snippets — 2026-11-08

A retrieved source can prepare one fresh unapproved draft only after the user
explicitly opens/loads normal project notes. Existing dirty drafts or saved-note
edits are preserved; New note is an explicit reset. Copy adds method/retrieval
time/full title to the source label and preserves the whole URL/excerpt, leaving
note text and optional asserted hash blank. User curation, fresh approval and
ordinary Save are still required; edits revoke approval. Metadata/source edits
are the user's assertions, never independent page authentication or factual proof.

Larger inspectable sources need not fit notes: label128/reference256/excerpt1024/
note1024 UTF8 and complete record2048 still apply. UI sizing conservatively
reserves maximum valid IDs/checksum overhead; near-boundary fits can be refused.
Widget roundtrip changes (including CR/LF normalization) refuse before editor
mutation. Refusal never silently shortens fields; manual reviewed editing remains
available. Saved-note fit remains separate from whole-reference1024 chat fit.

A copied draft binds source and target generation/revision. Source reset/clear,
project/private/selection/close/reload/error/revision changes revoke it. Clearing a
source does not erase an already saved note or exported copy. A pending explicit
save can have committed before cancellation; the UI requires reopen/reload to
check. There is no automatic retry/rebase/undo, extra durable source cache or
training. Real browser/HTTP/disk tests demonstrate capture/retention mechanics,
not useful model recall or full automatic PlanC memory.
