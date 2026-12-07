# CHLOQ local software preview

This is a code-only private preview, not a qualified AI beta. It contains no model
or runtime binaries, credentials, saved project notes, transcripts or live logs.
The source commit and every delivered file are listed in release-manifest.json.
A checksum checks bytes; it is not a publisher signature or a license grant.
The project remains all rights reserved. Node and optional native/model artifacts
are external dependencies; their separate licenses and qualification still apply.

The preview includes an explicit one-project preservation command:

```bash
node scripts/preserve_project_memory.mjs --source-dir /absolute/project-memory --project example-project --destination-dir /absolute/new-private-copy
```

It makes another persistent copy of approved note/source text. Later source
deletion does not delete it. The parent must already exist; the destination must
be new, outside source/Git/credentials/models, with no symlink components. The
new directory is0700 and `preserved-project.json` is0600. It validates committed
records and can read beside an unread recall marker without removing it or
claiming its owner died. Stages, mutation locks, malformed data and capture drift
refuse. The copy is historical and inert: it does not restore/unblock the source,
activate memory or authorize model use. Do not rename it into an active store.
An incomplete result may retain private partial or published files; no rollback
or automatic cleanup is promised. Fixed receipts omit note text and source paths.

Use a dedicated destination outside all working memory stores. Configured/default
roots and ancestor store/recovery markers refuse without reading marker bodies;
this prevents a copy's new directory from disabling a different recognized store.
Arbitrary project-only orphan roots and concurrent creation of an unregistered
store are not globally discovered by this bounded guard.

Historical import is a separate explicit action. It can reintroduce facts deleted
or corrected after export and creates independently retained local data. Review
the chosen file/project, compute its SHA256 independently, then provide both that
hash and fresh historical-copy approval:

```bash
sha256sum /absolute/preserved/preserved-project.json
node scripts/import_project_memory.mjs --input /absolute/preserved/preserved-project.json --project example-project --approved-sha256 SHA256_YOU_REVIEWED --approve-historical-copy --destination-dir /absolute/new-private-container
```

The file's approval flags never supply new consent, and the CLI never invents an
approval hash. SHA256 identifies reviewed bytes, not truth or authorship. Only
one supported nonempty project is imported, preserving exact note/source strings
and assertions with entirely new durable identities. Private scope, invalid or
oversized/unsafe input, wrong hash and empty projects refuse before output.
Use a fresh private container outside source/Git/credentials/models/working
stores and outside the input file's whole containing directory. Parent must
already exist; no symlink components. No existing target is overwritten.

Success is `IMPORTED`, with the complete usable root at `container/records`.
Staging is removed only after durable final validation. The original store and
export remain unchanged. No app configuration/start/selection/model call occurs
automatically. After an owned clean shutdown and normal prerequisites, explicitly
choose that `records` root through `CHLOQ_PROJECT_MEMORY_DIR` at usual startup.
Do not bypass an unconfirmed native cleanup hold or start competing generations.

Incomplete import may retain private `.unfinished-records`, a blocked final
`.stage`, or complete-but-uncertain final records after guard release. Cleanup
faults can retain an extra generated copy. Never assume rollback or delete guards
to force success. Forgetting records does not erase original/export/retained
staging copies. The command does not repair or unlock the original source.

Use Linux and Node.js18.19 or newer (this preview was tested with Node24).
Compare the archive SHA256 with a trusted build receipt before extraction. The
verifier checks an unpacked directory; it is not a safe extractor for arbitrary
untrusted archives. After matching the archive hash to a separately trusted
receipt, extract into a new private directory while preserving packaged modes:

```bash
mkdir --mode=700 -- /absolute/new-private-preview
tar --extract --gzip --same-permissions --no-same-owner --file /absolute/chloq-local-preview.tar.gz --directory /absolute/new-private-preview
```

The explicit permission flag prevents a restrictive shell umask from changing
the manifest's expected file modes. Use it only for the already verified CHLOQ
archive; do not overlay an existing installation. From the extracted directory,
verify the freshly unpacked payload before first start using the expected
manifest hash from the separately retained build receipt:

```bash
node scripts/verify_local_release.mjs --directory . --expected-manifest-sha256 HASH_FROM_BUILD_RECEIPT
npm start
```

The launcher checks application prerequisites, then starts the loopback app on
127.0.0.1:3000. This prerequisite check does not qualify inference. Do not bind it
to a public interface. Keep your current version and data; do not extract over a
running installation or an installation with uncertain native cleanup.

Set CHLOQ_LLAMA_BIN to an explicit absolute reviewed executable and CHLOQ_MODEL_DIR
to an explicit absolute model directory when configuring local inference.
Registry, doctor, verifier and launcher use these same locations. Neither path
setup nor a successful download proves useful model behavior. Known crashed and
diagnostic-only runtime holds still block production use. Missing thermal/memory
observations refuse local execution. No model is installed or loaded by this
package builder, verifier or prerequisite check.

Use dedicated external data directories for CHLOQ_PROJECT_MEMORY_DIR and
CHLOQ_KEYSTORE_DIR; keep assets and data separate. Project notes load/select only
when explicitly requested. Selected notes make the entire derived conversation
local-only; changing selection/project/privacy or editing its project starts a
fresh conversation. Closing the notes panel retains its metadata-only selection.
No transcript archive or automatic trusted model memory is included.

This archive supports a cold code-only installer. Unpack the approved archive
into a fresh directory using the instructions above, then copy its verified
payload to another new private directory with the separately retained pin:

```bash
node scripts/install_local_release.mjs --directory /absolute/fresh-unpack --expected-manifest-sha256 HASH_FROM_BUILD_RECEIPT --destination /absolute/new-installation
```

The installer verifies source and copied bytes, rejects existing destinations,
symlink ancestors and recognized data/Git locations, and retains an `.installing`
marker after interruption. For `PACKAGE_OUTPUT_INVALID`, choose a fresh path
beneath an existing directory outside Git checkouts and application data. The
marker is durable before runnable files are copied and is removed only after
destination validation. The preview launcher
refuses any marker entry, including dangling symlinks. Keep incomplete evidence;
retry into a different new directory. Nothing starts automatically. Keep notes,
encrypted credentials and models in separate external directories. Do not move
native PID/identity, lock or quarantine records between generations.

After the current application and its owned native work have stopped cleanly,
start the new generation with the same explicit external data directories. A
failed or unconfirmed native cleanup still blocks switching. Reinstalling the
same verified version and reusing external records has an automated recovery
drill. Cross-version data compatibility and automatic downgrade are unqualified.
No live updater, automatic backup/migration or uninstall workflow is included. Operational PID/log/lock/quarantine paths still belong to
the unpacked generation; do not run two generations against one native endpoint
or copy stale ownership records between them. Code rollback and data rollback
are different operations. Preserve memory revision identities and keep encrypted
keys plus their matching master key together. A failed/uncertain cleanup or store
publication needs reviewed recovery; never delete evidence to make a check pass.

The strict verifier expects a fresh payload with no extra files. Runtime-generated
state is not a package member; verify another fresh unpack rather than deleting
user data to silence a verification refusal. The archive deliberately omits the
source test suite and development package scripts. Source/mirror regression,
synthetic browser checks and real model qualification are separate evidence.


## Private alpha candidate status — 22 November 2026

Local only, Hybrid and Direct Cloud are explicit next-request choices. Web-search
consent is independent; Local only and private/selected-note scopes disable it.
The server must acknowledge restricted permissions before a draft is consumed.
Required search tasks refuse empty usable evidence before model generation. This
bounds one source of unsupported current-fact answers; snippets themselves remain
unverified. Main-input labeling and a controlled response-ready announcement are
included. The simulation-only streaming source is excluded from delivery.

Sandbox previews display projected routes and confer no execution authority.
Live chat plans against host hardware readings and keeps the draft if it
receives a preview response.

A normal single-task text reply sends the current request once when the
issued task already matches the admitted user turn. Earlier conversation
turns and evidence-bearing requests retain their full context.

For opt-in local arithmetic, launch with `CHLOQ_ARCHITECTURE_V2=1 npm start`
and send a standalone request such as `Calculate 0.1 + 0.2`. The supported
grammar covers `+`, `-`, `*`, `/`, signed numbers and parentheses. It returns
exact decimals or reduced fractions. Native tool admission still checks memory
and temperature. Word problems and requests that depend on earlier messages
use ordinary routing.

For a paired credential backup, stop the application, retain keys.enc AND its
matching master.key in a private independent location, and keep the directory0700
and files0600. Restoring only one file can make the pair unusable. A missing master
key refuses credential reads/mutations and does not reset existing ciphertext.
Restore a reviewed matching pair into a NEW private directory and select it using
CHLOQ_KEYSTORE_DIR. Preserve the broken source as evidence. This backup permits
credential recovery and must be protected as carefully as the live keys.

The project-note preservation and historical-import commands above are the
supported explicit recovery path when source recall ownership cannot be safely
released. The source is not automatically repaired. Historical imports can revive
later-deleted facts and require fresh review. Original-store crash-owner takeover
and interrupted mutation recovery remain acceptance gaps.

The candidate runs as Linux application software with external Node18.19+ and
optional qualified model/provider setup. Windows11 on the ASUS target, useful
real-model answers, direct-versus-routed advantage, physical thermals/memory and
full crash/backup qualification remain pending. A successful package check or
synthetic provider test does not close them. The manifest retains release-blocked
and qualification-not-performed status until those gates pass.

Cold model startup now verifies the selected GGUF file and companions against the
pinned registry hashes before the shell changes its runtime. The selected verifier
can be run manually using `node scripts/verify_models.mjs --tier 3B`. Symlinks,
hardlinked weights, invalid headers, changed files and absent selected tiers refuse.
Whole-weight reading adds startup I/O and stays inside the existing launcher
budget; large-model startup timing remains unqualified. Existing runtime holds
are not cleared, and warm reuse is not requalified by this cold-launch check.


Native lifecycle prerequisites updated2026-11-22: the code-only app preview still
needs Node/Linux only. Actual local inference additionally requires the platform
process-control adapter. Linux currently needs `/usr/bin/python3` with
`os.pidfd_open`, `signal.pidfd_send_signal` and permitted kernel support. Doctor's
local profile observes this prerequisite without reading keys or launching models;
the app profile does not require Python. Failure is blocked native execution,
never a numeric-PID fallback. Windows process-handle support remains future work.

For the Windows target, run the read-only `node scripts/doctor.mjs --json
--profile local --tier 3B` from the source checkout under ordinary load.
The report includes available physical memory and the cold estimate.
Use it to record headroom. The Windows platform and process-control checks
remain blocked, and the doctor acquires no reservation.

After upgrading an old unauthenticated warm runtime, use the reviewed launcher
to replace only its verified owned identity. A live unowned port8080 listener must
be stopped by its owner; CHLOQ will not adopt it or send it content. New launches
use private per-runtime API-key-files. Do not copy these files or operational PID
state between installations. Unknown cleanup retains quarantine and its original
identity; neither deleting PID files nor restarting is proof native work ended.
Queue/inference retain caller limits, cold initialization has a separate90s cap,
and the original180s interaction remains the overall bound. Actual model-load
performance is unqualified. Existing crash holds still apply.


With the existing `CHLOQ_ARCHITECTURE_V2=1` opt-in, enter a standalone command:

```text
Sum approved amounts:
A | APPROVED | +42
B | REJECTED | +1000
C | APPROVED | -8
```

The result is 34. Use up to 64 distinct uppercase IDs and signed or unsigned
integers of at most 18 digits. Status must be APPROVED, PENDING or REJECTED.
The total is unitless and covers APPROVED rows only. The standalone tool applies to complete matching input. A malformed standalone
table in normal or private chat is refused before model planning, with the draft
kept for correction. Contextual and explicitly direct-cloud requests retain
their existing behavior.
