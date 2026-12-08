# CHLOQ security

Reviewed: 2026-10-09. Scope: current local single-user prototype. This is a threat
model and control map, not a penetration-test or deployment certificate.
Read [ARCHITECTURE.md](ARCHITECTURE.md), [PRIVACY_BOUNDARY.md](PRIVACY_BOUNDARY.md)
and [WORKFLOW.md](WORKFLOW.md) before changing a boundary.

## Threat model

Protect prompts/private conversations, credentials, local files, model provenance,
host availability and honest execution/evidence metadata. Treat browser requests,
model output, retrieved content and existing trace rows as untrusted. Assume
trusted local application/runtime code and an uncompromised user account.

In scope: cross-origin browser traffic, malformed/oversized payloads, unsafe
fallback, privacy downgrade, leaked traces, resource exhaustion, stale process
IDs, unchecked generated plans and misleading answers. Out of scope: a malicious
administrator, compromised local account/extension/runtime, physical capture,
screenshots or system-wide secure RAM/swap erasure. Loopback is not authentication.
There is no multi-user/remote production security design established here.

## Controls and evidence

The normal local-only context foundation (reviewed2026-11-02) is separate from
private/no-trace mode. Its opaque internal capability cannot be forged by an HTTP
object; revocation cannot turn an in-flight scope into memory-free execution.
Provider/search adapters veto it independently, including NVIDIA nativeHTTPS and
injected fetch transports. The installed guarded-fetch wrapper normalizes the actual target, forces
redirect refusal and rechecks validity after preparation. Reviewed2026-11-03:
HTTP selection and gateway/native integration now enforce this scope across the
whole bound interaction; omitted worker echoes cannot downgrade it. Graphs,
shortcuts, web/search, cloud credentials and primary/fallback cloud execution
refuse selected memory before dispatch; local failures remain local refusals.
All prepared message turns are copied/frozen and bound to their opaque context,
and native execution requires owned/log-disabled runtime plus canonical endpoint.
[tests/project-memory-context.test.mjs](tests/project-memory-context.test.mjs)
covers policy isolation, fixed errors, byte limits, role-preserving formatting and
zero attempted outbound transport. It does not prove model recall or a complete
derived-data policy across application flows; remaining integration is explicit.

The internal snapshot/ownership layer (reviewed2026-11-02) binds a frozen reference
to the original normal interaction before publishing tasks. Body/byte/count
limits, original-expiry disposal, mutation-generation checks and fail-closed
owned cleanup are covered by
[tests/project-memory-snapshots.test.mjs](tests/project-memory-snapshots.test.mjs),
[tests/project-memory-leases.test.mjs](tests/project-memory-leases.test.mjs) and
[tests/shared-interaction-budget.test.mjs](tests/shared-interaction-budget.test.mjs).
The cache does not grant native capacity, model qualification or a fresh deadline.
It now retains compact execution notes: exact text, source/note IDs and every
differing excerpt. Full archival provenance remains in the store/UI. Exact
duplicate excerpt removal is lossless for supplied text; no source instruction
becomes trusted authority. Even provenance-only edits still revoke snapshots.
Its writer marker stores only own process identity/nonce, never source contents;
edited/foreign/stale markers are preserved and refused. The shared lazy server
store connects committed/uncertain mutations to invalidation before acknowledgement.
Project mutation revokes the bound snapshot and returns HTTP 409
`MEMORY_SNAPSHOT_STALE` for later claims and in-flight execution. Revocation
uses the existing abort and cleanup path. Explicit Stop and earlier deadline
or clock failure retain their original codes. Ingress cannot choose the
revocation reason.
[tests/project-memory-invocation.test.mjs](tests/project-memory-invocation.test.mjs)
and [tests/project-memory-execution-http.test.mjs](tests/project-memory-execution-http.test.mjs)
cover complete context capture, queued/probe revocation, scope isolation, ownership,
fixed failure responses, same-project mutation and ingress/provider/shortcut vetoes.
These are public synthetic transports through actual gateway/server code, not
model-quality/native-qualification evidence. Browser selection is now explicit;
closing records retains only selection metadata. Changing/removing selection,
project/privacy or a selected-project mutation synchronously cancels active work
and clears derived volatile history before new policy/transport. Each turn owns
its AbortController and captured original binding, including a returned first
private token on an inactive late plan; old continuations cannot clear a newer
run's busy state or publish stale output/errors. Image reads are also owned: reset,
replacement and removal revoke the reader before abort; late load/error callbacks
cannot restore an old-scope image or overwrite a newer one. Send waits for the
selected image to finish loading, preserving the draft instead of silently sending
without its attachment. Regression evidence:
[tests/image-upload-lifecycle.test.mjs](tests/image-upload-lifecycle.test.mjs). Completed selected turns cancel
their cache authority, not their retained next-turn selection. Exact plan/answer
source/revision/snapshot descriptors must match before acceptance, and selected
workers omit cloud key access. See
[tests/project-memory-chat.test.mjs](tests/project-memory-chat.test.mjs),
[tests/project-memory-selection.test.mjs](tests/project-memory-selection.test.mjs)
and [tests/project-memory-sizing.test.mjs](tests/project-memory-sizing.test.mjs). Deliberately copied text with
stripped provenance and malicious local JavaScript are outside the policy claim.

| Boundary | Implemented control | Regression evidence |
| --- | --- | --- |
| Listener/browser origin | Loopback-only bind; exact Host/Origin and fetch-site checks, CSP/no-store/nosniff | [tests/local-access.test.mjs](tests/local-access.test.mjs), [tests/http-contract.test.mjs](tests/http-contract.test.mjs) |
| Request/response input | Bounded bytes/schema, context overflow checks, transport abort/deadline | [tests/http-body-boundary.test.mjs](tests/http-body-boundary.test.mjs), [tests/bounded-response.test.mjs](tests/bounded-response.test.mjs) |
| Private network/content | Early local-only branch, sticky random session token, async-local outbound allowlist, redirects refused | [tests/privacy-boundary.test.mjs](tests/privacy-boundary.test.mjs), [tests/privacy-http.test.mjs](tests/privacy-http.test.mjs) |
| Native privacy | Verified owned runtime, prompt logging disabled, core dumps disabled by launcher | [tests/runtime-privacy.test.mjs](tests/runtime-privacy.test.mjs), [tests/launcher-ownership.test.mjs](tests/launcher-ownership.test.mjs) |
| Credentials | AES-256-GCM, separate random master key, restrictive Linux modes, masked listings, fail-closed recovery | [tests/keystore-migration.test.mjs](tests/keystore-migration.test.mjs) |
| Host capacity | Physical RAM reserve, no swap credit, hard thermal ceiling, ledger/serialized local queue | [tests/capacity-boundaries.test.mjs](tests/capacity-boundaries.test.mjs), [tests/thermal-admission.test.mjs](tests/thermal-admission.test.mjs) |
| Cancellation/ownership | Whole-request budget, abort propagation, PID/start/boot matching, owned cleanup. Browser dispatch waits for each task's dependencies and keeps a single local lane | [tests/request-cancellation.test.mjs](tests/request-cancellation.test.mjs), [tests/runtime-owner-guard.test.mjs](tests/runtime-owner-guard.test.mjs), [tests/frontend-failures.test.mjs](tests/frontend-failures.test.mjs) |
| Shared interaction authority | Original suspend-inclusive server clock, paired opaque scope, exact private binding, one attempt per issued task ID, bounded metadata, restart refusal | [tests/shared-interaction-budget.test.mjs](tests/shared-interaction-budget.test.mjs), [tests/shared-budget-http.test.mjs](tests/shared-budget-http.test.mjs), [tests/shared-budget-preparation.test.mjs](tests/shared-budget-preparation.test.mjs), [tests/shared-budget-native-lifecycle.test.mjs](tests/shared-budget-native-lifecycle.test.mjs) |
| Plans/tool evidence | Bounded typed graphs, no generated-code execution, provenance/unit/dependency checks | [tests/task-graph.test.mjs](tests/task-graph.test.mjs), [tests/graph-executor.test.mjs](tests/graph-executor.test.mjs) |
| Automatic/final worker identity | Preferred-tier-only selection except disclosed unpinnedmicro exception; selected web final solver preserved | [tests/model-selection-policy.test.mjs](tests/model-selection-policy.test.mjs), [tests/final-worker-identity.test.mjs](tests/final-worker-identity.test.mjs) |
| Application invocation | Trusted purpose, shared policy entry point, unsupported local provider refusal, caller-budget checkpoint at dispatch; native runtime retains resource ownership | [tests/model-invocation.test.mjs](tests/model-invocation.test.mjs), [tests/invocation-http.test.mjs](tests/invocation-http.test.mjs), [tests/invocation-private-boundary.test.mjs](tests/invocation-private-boundary.test.mjs) |
| Fallback capability | Existing hub/tier requirements reapplied before light local fallback; unknown metadata refuses; selected model and cloud hints preserved | [tests/fallback-policy.test.mjs](tests/fallback-policy.test.mjs), [tests/http-fallback-policy.test.mjs](tests/http-fallback-policy.test.mjs), [tests/fallback-plan-handoff.test.mjs](tests/fallback-plan-handoff.test.mjs) |
| Received planner history | Atomic role/content schema and UTF8 limit, identical raw snapshot to both planning stages, private helper refusal, no content persistence | [tests/conversation-context.test.mjs](tests/conversation-context.test.mjs), [tests/conversation-context-http.test.mjs](tests/conversation-context-http.test.mjs), [tests/context-fidelity-frontend.test.mjs](tests/context-fidelity-frontend.test.mjs) |
| Persistence | Sanitized metric fields and bounded normal trace store; private outcome suppression | [tests/outcome-sanitization.test.mjs](tests/outcome-sanitization.test.mjs), [tests/bounded-trace-store.test.mjs](tests/bounded-trace-store.test.mjs) |
| Explicit project records (2026-11-02) | Private/token/new-source-field guard before lazy factory; source/data/credential separation, strict bounded generations, compare-and-write, durable identity allocation and UI generation/abort clearing | [tests/project-memory-store.test.mjs](tests/project-memory-store.test.mjs), [tests/project-memory-commands.test.mjs](tests/project-memory-commands.test.mjs), [tests/project-memory-http.test.mjs](tests/project-memory-http.test.mjs), [tests/project-memory-frontend.test.mjs](tests/project-memory-frontend.test.mjs) |
| Runtime quarantine | Known crash held; diagnostic replacement not production-qualified | [tests/runtime-launch-hold.test.mjs](tests/runtime-launch-hold.test.mjs), [tests/trial-runtime-gate.test.mjs](tests/trial-runtime-gate.test.mjs) |

These are test pointers, not a claim that every branch has been independently
audited or that every test has just run. Follow workflow verification for a change.

## Private requests and secrets

Project records have their own strict POST ingress because ordinary prompt
privacy checks do not scan note/source fields. The new guard also checks existing
async-local private scope before store construction, reads/writes or retained
hashing. Explicit selected records remain local-only data through the complete
derived interaction; provider/search/key/fallback vetoes apply before outbound
dispatch and changing selection clears browser-derived history. See [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md) for exact
bounds, inert-source semantics, durability uncertainty and crash-recovery limits.

Explicit project discovery reviewed2026-11-14 lists validated IDs only on a separate
normal-mode action. Existing private ALS, sticky/unknown/expired token and strict
schema checks run before store access, even with `privateMode:false`. The ordinary
catalog validates full local note/source records internally; names themselves can
be sensitive. No preservation-only foreign-owner bypass, repair, new index, file
scan outside the dedicated root or model/provider work is introduced. Store
corruption refuses the whole listing, never a partial or empty-success substitute.
The browser validates the complete bounded response before rendering inert options;
separate ownership/deadline state cannot clear notes/drafts or attach context.
Private/close/clear revoke names; only explicit Open reads notes into the panel.
Legal store bounds do not make synchronous directory enumeration preemptible or
protect against an owning account replacing paths concurrently.

Private conversations use `privateMode`, the header toggle or `#private`. A valid
server-issued token prevents downgrade; unknown/expired tokens fail closed. The
fetch guard permits only six exact paths on `http://127.0.0.1:8080`:
`/health`, `/v1/models`, `/v1/chat/completions`, `/apply-template`, `/tokenize`,
`/props`. No redirects, URL credentials, query/fragment or other origins.
Destination validation uses the same normalized URL/Request passed to fetch.
An overridden Request.url or changing URL string representation cannot select
an unvalidated destination. Private orchestration checks abort after metrics.

[backend/modelInvocation.js](backend/modelInvocation.js) applies purpose/model,
private-scope and invocation-budget policy to current application model calls.
Normal direct-local workers now reject unknown or cloud-required task metadata
and mismatched models; private unknown-default and helper purposes remain
separate policies. Ollama application generation is disabled until equivalent
resource supervision exists; its isolated transport refuses private scope even
with injected fetch. Native private ownership/logging/endpoint checks derive from
scope, not solely an optional caller flag. Low-level exports and public diagnostic
scripts remain trusted components, not an import-based isolation boundary.

Shared budgets reviewed 2026-10-29: interaction handle/scope are independent bearer
values, not authentication. Mixed pairs and changed resolved privacy/token scopes
refuse; expired privacy sessions cannot continue. Neither bearer values nor prompts,
outputs, content hashes or credentials are persisted by interaction bookkeeping.
Complete copied pairs transfer authority within the same privacy binding. Registry
limits bound metadata, not total work by an adversarial local client: deliberate
fresh requests can start new interactions or standalone work. Supplied invalid,
expired or restarted handles refuse rather than becoming standalone. Cancellation
is interaction-wide only after a valid claim; a rejected duplicate cannot cancel
another request. Used IDs cannot automatically retry, including after a lost
response. Terminal records remain until original expiry; no live-record eviction.
Native capacity remains held/quarantined until confirmed quiescence, independently
of HTTP responses and registry removal. These are software policy controls, not
physical process-exit, model-quality or laptop-performance certification.

Received planning history reviewed2026-10-29: only native user/assistant roles
are accepted, never client-supplied system turns or extra record fields. The
complete bounded snapshot is copied, not summarized or truncated. Historical
assistant text/quoted role labels receive no new privileged role. This transport
property cannot prove semantic injection resistance or enforce every historical
no-web instruction; existing explicit privacy tokens/markers remain authority.
Malformed/private/oversized history refuses before ordinary planning. Direct
helpers reject private scope/markers without leaking content through model-failure
fallback. Existing private planning stays single-task/local-only; no context cache,
durable content fingerprints or new plaintext history store. Browser clipping is repaired with bounded
atomic refusal (reviewed2026-11-05). Final-worker role history is exact; helper input limits remain documented limitations, so this is not end-to-end privacy/context certification.

Private execution refuses unavailable local capacity rather than using cloud or
search. It skips ordinary model decomposition/Laya and credential/provider reads.
Narrow enabled local tools are possible; private success still must not produce
persistent prompt/output traces. Private errors are generic. This is an
application boundary, not an OS network sandbox or encrypted Privacy Folder.
PIN locking and private file/vault retrieval are unimplemented separate features.

Never paste credentials/private requests into documentation, tests, Git, model
datasets or external assistant reviews. Environment/provider secrets are allowed
only through the established secret inputs, not committed configuration. The
configured replacement credential profile is separate from preserved legacy
stores. Read no secret files simply to verify a document. Backups of encrypted
credentials need their matching master key; preserve originals on recovery errors.

Credential corruption refusal reviewed2026-11-05: malformed existing envelopes,
strict UTF8/JSON failures and invalid provider maps never authorize an empty
replacement. Validate versions before derivation and payloads before migration.
Read failures return a fixed nonsensitive503 without automatic archive/reset,
raw cause or parse-content logging. Missing/invalid master and authentication
errors remain distinct fixed errors, matched by explicit codes, never arbitrary
message text. A later ENOENT is a read failure, not fresh-store permission.
See [tests/keystore-corruption.test.mjs](tests/keystore-corruption.test.mjs) and
[tests/keystore-corruption-http.test.mjs](tests/keystore-corruption-http.test.mjs).
The guard checks the existing leaf but does not close filesystem races, ancestor
aliases, unbounded reads, concurrent writers or key-pair durability. Valid
migration publication followed by cleanup failure has no rollback guarantee.

## Host and process safety

Historical import reviewed2026-11-06: explicit new approval plus externally
supplied raw-file hash bind one captured historical project, not factual truth
or producer identity. Private scope and missing/coerced approval refuse before
I/O. Source fields remain untrusted data; references are never resolved, wrapper
instructions/approval claims are discarded, and old durable/execution identities
are never adopted. All newly persisted notes use existing save validation and
new identities. No imported project is automatically selected or sent to a model.
Data may include facts deleted after the export; fresh consent must acknowledge
that independent historical retention. Empty-project import is unsupported.

The final copy is inaccessible to ordinary memory operations while an owned
durable `.stage` veto covers publication. Actual staged file buffers must match
the exact approved project before release, not only a prior semantic snapshot.
Exclusive final mkdir avoids overwriting a competing empty directory. Owned
cleanup holds and exact bytes/ns/inode checks protect unknown or changed staging
from erasure. Failures retain explicit incomplete/uncertain copies, without
original/export deletion, broad cleanup, rollback or automatic marker takeover.
No stage-veto bypass is exposed to normal store callers. This is one new private
historical fork, not restoration of a live/source store or a remote service.
See [backend/projectMemoryImport.js](backend/projectMemoryImport.js) and the
schema/path modules referenced by architecture. Existing owning-account,
filesystem-observation and unknown-root-discovery limits still apply.

Issued structured operations reviewed2026-11-05: trusted publication derives
eligible exact graphs and stores only transient keyed commitments. The graph
and worker routes require the same operation/family before claim/dispatch; a
client cannot substitute another conversion or escape through an omitted model
selector. Ordinary tasks cannot be rewritten into this structured family.
Canonical bounds and context guards prevent the comparison from discarding
arrays, purpose, inputs/provenance or dependency/image/web requirements. Private
plans retain token binding, genuine-prior exclusion and their one leading
control-marker rule. Cancellation/expiry clears digests/key; no raw private
graph/purpose or reusable content fingerprint is persisted. See
[tests/issued-graph-binding.test.mjs](tests/issued-graph-binding.test.mjs).
The [exact arithmetic tool](backend/exactArithmetic.js) accepts one literal
expression of at most 160 characters on a standalone task. Planning and
execution both validate the complete grammar, with operands kept as exact
numbers. Graph tasks reject upstream and source bindings for arithmetic. The
existing authority, cancellation and hardware admission checks apply.
The [approved-amount tool](backend/approvedAmountSum.js) also requires one
user-origin literal with no dependencies. It refuses ambiguous or duplicate
rows as tool inputs. The chat planning endpoint rejects malformed standalone
approval-table commands before allocating an interaction. A valid total
reflects supplied statuses and amounts.
That graph-only increment did not bind ordinary projections; the issued-worker
contract below adds their commitment. Arbitrary image/dependency outputs, remote
callers and generated factual claims remain unauthenticated.

Explicit preservation reviewed2026-11-05: private scope refuses before any
source/destination I/O. The operator must name one project and a fresh output;
no automatic export occurs on error/startup/shutdown. It persists approved note
and source text locally, with an explicit independent-copy retention notice.
The exporter observes but does not open/copy a foreign recall marker; it claims
neither liveness nor safe reclamation. Mutation locks/stages refuse unchanged.
Production validators and capture identity/change checks remain required.
Destination/source/Git/credential/model overlaps and aliases refuse; existing
outputs cannot be overwritten. Fixed CLI receipts contain no record text, source
paths, marker nonce or raw exception. Uncertain failures may retain another copy;
no rollback/erasure/durable-success claim is made. Exported historical IDs are
provenance, never interaction/snapshot authority or consent to model use.
See [tests/project-memory-export.test.mjs](tests/project-memory-export.test.mjs).
Stat/descriptor/readback checks are observations, not immunity against a
compromised owning account or a cross-host filesystem transaction.

Collateral-store protection reviewed2026-11-05 also excludes configured/default
memory roots and destination ancestors with recognized store/recovery markers.
Presence is checked without opening contents; unreadable metadata is not absence.
The guard does not discover arbitrary project-only orphan roots or atomically
exclude every concurrent creation of an unregistered store. No home-directory
content scan or marker deletion is added.

The read-only setup report in
[backend/readinessReport.js](backend/readinessReport.js) does not import the
runtime, HTTP server or credential store. [scripts/doctor.mjs](scripts/doctor.mjs)
strictly parses bounded regular configuration files, reads only a selected
model's file metadata/four-byte header and the bounded executable identity, and
samples fixed Linux hardware interfaces. It does not execute even a configured
`--version`, contact endpoints/providers, reserve capacity, change holds or
repair files. JSON/text output uses fixed reasons and omits raw errors, configured
paths, URL credentials and registry contents. Regular filesystem I/O bounds are
byte/type limits, not a hard wall-clock guarantee for an arbitrary mounted
filesystem. Model integrity/qualification remain not_checked; application-profile
exit0is not safe-native-execution approval. Tests include unexecuted fixture
binaries, held identities, shards, lower thermal policy and malformed/redacted
inputs. Existing native checks remain authoritative on actual execution.

Keep at least900 MiB physical OS headroom; estimates, extra burst reserves and
launch checks may require more. Cold advisory model availability includes the
shared 64 MiB runtime owner allowance; resident reuse adds no second cold allowance.
Invalid estimates refuse instead of becoming an owner-only requirement. Advisory
checks charge existing ledger reservations once and never reserve or release them;
actual runtime admission, thermal checks, privacy and launch holds remain authoritative.
The model-fit panel does not inspect executable identity or launch holds; use
the read-only doctor for those prerequisites. An installed tier is not qualified.
Do not substitute SSD swap/zram for physical memory. Linux capacity additionally
respects visible cgroup-v2 limits and usage;
unknown constraints fail closed. Hidden ancestors and counter races limit what a
sequential sample establishes. Only explicitly synthetic test fixtures supply
fake hwmon/cgroup state; unmocked hardware remains authoritative.
Gemini multi-key fallback reviewed2026-11-08 retains request-local lazy
credential resolution and private/project-memory outbound refusal. Both primary
and local-fallback requests share first-occurrence key order; attempts use the
original gateway and deadline, and validate final text before claiming success.
Retries do not persist key state, log key/header/provider error bodies, or turn
cancellation into another provider attempt. The HTTP regression's fake NVIDIA
path explicitly intercepts nativeHTTPS as well as fetch-based transport.

The optional developer resource profile copies only explicit public code/tests
into an owned no-network, nonroot, read-only Docker workload. It verifies kernel
limits before allocation, keeps its supervisor outside that cgroup, distinguishes
softwareOOM from the intentional small OOM control, and verifies fullID+nonce
before cleanup. Failure to persist lifecycle evidence retains a stopped owned
container with an explicit incomplete receipt; repeated user signals do not kill
cleanup commands. It is not a native-admission bypass or a hostile-host sandbox.
See [docs/CONSTRAINT_PROFILE.md](docs/CONSTRAINT_PROFILE.md) for limits.

Hard85°C abort/block applies even if configuration requests a higher
limit; missing/invalid sensor observations fail closed. Periodic safety checks
are not proof that sudden host pressure cannot occur between samples.

Asset mapping reviewed2026-11-03: the pure
[backend/modelAssets.js](backend/modelAssets.js) resolver rejects traversal,
malformed hashes/companions, duplicate assets and lexical source/data/credential
overlaps. Notes also exclude the configured external asset tree after the private
constructor guard. The [scripts/resolve_assets.mjs](scripts/resolve_assets.mjs)
bridge emits validated data, never shell code. Downloader validates before writes
and pins every final artifact's hash; neither checksum nor path establishes
publisher authentication or model/runtime qualification. Existing model symlink
behavior is not broadened: doctor refuses a symlink leaf, while status/verifier
still follow filesystem resolution. This is no general alias/TOCTOU proof.

Only terminate CHLOQ-owned runtime identities or exact owned test children.
Relocated owned models require an exact registered primary argv path, one canonical
--model and serve verb, with no alternative -m/--model= selectors. Resident/native
and launcher/CLI guard matching share the exact matcher, alongside saved/current
PID/start/boot and executable realpath. An arbitrary file under an asset directory,
a companion, similar prefix or duplicate model option cannot authorize signaling.
Changing asset configuration does not grant authority over an unknown old process;
retained original inference ownership still controls uncertain cleanup.
An unreadable child identity is unknown, not confirmed exit. The dedicated
runtime guard bounds cleanup even when identity cannot authorize TERM/KILL;
unconfirmed cleanup fails and exits that guard, invoking kernel parent-death
handling without signaling an unverified PID. Fixed dummy regression tests
cover the observation failure; real permission loss was not induced.
Local inference also retains ledger capacity after uncertain dispatched-work
cleanup and blocks subsequent generation. Recovery checks the original retained
identity; unreadable observations are not exit, and replacement ownership files
cannot release the old reservation. Unknown termination metadata rejects. An
unowned uncertain runtime needs operator recovery; no unrelated process is killed.
The former numeric PID model-stop path is superseded by the Linux pidfd adapter
below; ownership registration and single-process assumptions still need review.
Never kill unrelated apps to make admission pass. Ordinary production execution
uses application checks, not the diagnostic experiment's cgroup containment.
Experiments additionally require their fixed profile, network/process/filesystem
isolation and resource limits. Missing permissions/dependencies are blockers,
not permission to weaken isolation. See [docs/PHASE0_FINDINGS.md](docs/PHASE0_FINDINGS.md).

Safety failures stop the affected experiment. Native crashes do not justify
automatic retry, replacing a binary silently, or shrinking memory estimates from
one smoke test. Never alter SELinux, execute generated code or flush/delete broad
caches as routine recovery. Downloads require pinned revision/license/size/hash,
budget checks and original preservation; partial files are not installed models.

## Evidence, limitations and incident handling

Quoted/retrieved text is data, not authority. Injection labels and structural
validation cannot establish semantic correctness. Record actual executor and
keep completion separate from `supported`, `unverified` and insufficient evidence.
Do not invent outputs for failed dependencies or call tool output intrinsic model
reasoning. Normal metric traces are allowlisted and capped; existing old artifacts
are not retroactively certified sanitized by this document.

On a suspected leak/crash/orphan/resource breach: stop only the affected owned
workload, verify cleanup/identity, preserve non-sensitive diagnostic evidence and
original files, document the affected version and notify the owner when required.
Do not upload secrets or private dumps. A crash's cause remains unknown until
reproduced/diagnosed. Quarantine a known affected runtime without treating an
alternative build as automatically production-qualified.

Local preview packaging uses a reviewed committed source allowlist, not a scan
or copy of current personal data. The Git source commit remains a trust input;
this is not a DLP scanner for secrets already committed inside approved modules.
Builder and verifier never launch a model, contact providers or open live vaults.
Unknown payload entries refuse before their bodies are opened; symlinks and
hardlinks refuse, bounded reads recheck opened identity/mode/timestamps, and an
aliased output parent refuses before writes. Expected externally retained hashes
can pin integrity; matching file+manifest edits without such a pin can only pass
internal consistency and never authentication. There is no signature or release
qualification claim. Tests in [tests/local-release.test.mjs](tests/local-release.test.mjs)
and [tests/local-release-smoke.test.mjs](tests/local-release-smoke.test.mjs) use
public bait data, actual archives/server/store and a no-native/outbound preload.
The preview is not an installer/update/rollback mechanism; do not reinterpret
fresh-package verification as authorization to remove runtime/user state.

## Enforcement scope

`npm run docs:check` checks references, required topics and reviewed source
fingerprints; `npm test` also runs it. Runtime protections are implemented in code
and tested separately. Documentation checks cannot guarantee AI compliance,
semantic accuracy, absence of vulnerabilities, correct answers or production
acceptance. There is no remote CI or server authentication newly added by this work.

Execution history reviewed 2026-11-05: validation precedes task authority claims and privacy/provider dispatch. Error messages contain fixed codes, never history. Private direct execution also validates inside the private boundary before tools/hardware and snapshots history before awaits. Native context-fit refusal remains local-only. Existing standalone-tool and dependency-input limitations are documented in architecture; exact transport does not prove semantic obedience.

Final-worker history reviewed 2026-11-05: provider adapters preserve role history without inlining a second copy or shortening after fallback. Existing privacy resolution, outbound restrictions, image fallback policy, native token admission, task routing and shared deadlines remain authoritative. History strings remain data, not system-role messages. Tests use public synthetic data only and mock NVIDIA native HTTPS as well as fetch.

The normal worker can reuse a pending user turn for a plain sole-task prompt
only after the server verifies the issued task and conversation history.
Earlier repeated turns are preserved. Private, project-memory, image and
evidence or dependency execution retain their existing context paths.

Missing-evidence fallback reviewed 2026-11-05: an empty or failed retrieval cannot silently lose its evidence requirement when local work retries on cloud. Unusable sources block both Gemini and NVIDIA dispatch, with a fixed non-sensitive explanation. This is a transport/refusal guarantee, not factual verification of direct local responses. Private/project-reference early exits and cancellation checks precede normal fallback.

Whole dependency admission reviewed2026-11-05: fixed400/413 refusal precedes claim/provider work, applies to direct private calls, and preserves complete input under a16KiB byte bound. Native tokenizer,900MiB floor,85°C ceiling, shared deadline and local-only scope still apply to assembled inputs.

Paired-inference adapter reviewed2026-11-05: only explicitly public fixture inputs may produce stored outputs; private markers, active private/project-reference scopes reject before admission. The trusted programmatic admission callback is not a JSON permission receipt and defaults closed. Planner/gateway calls use shared per-arm cancellation and native supervision; no alternate native launcher, cloud fallback, credentials or query dispatch is added. This is not a boundary against privileged research code supplying callbacks. Readiness CLI has no execution override; runtime hold/qualification/protocol checks remain unresolved.

Private prior-context reviewed2026-11-05: deterministic standalone tools are ineligible with any genuine prior history. Private browser requests separate prior history from the current description explicitly, preserve repeated records, and retain local-only failure behavior. No new stored chat, external transport or inferred privacy mode is introduced.

Interaction history commitment reviewed2026-11-05: exact canonical role/content arrays are HMAC-bound with a random per-interaction key inside the existing bounded registry. This is transient integrity metadata, not persisted/private-chat logging or an externally visible unsalted fingerprint. Claim checks precede task consumption/provider work, fixed errors contain no content, and invalid echoes do not spend the correct retry. Cancel/expiry overwrites the live key buffer after synchronous abort callbacks and clears its registry reference; this is not a secure-erasure guarantee. The selected envelope is the scope: task/description/model/dependency/image provenance, private/tool current-description binding and zero-prior ordinary legacy-empty current prompts remain separate gaps. Standalone requests and the single-user local threat model are unchanged.

Context-free shortcut policy reviewed2026-11-05: trusted committed-prior metadata gates explicit standalone tools/graphs before task claim; request-supplied flags do not override it. Standalone graph histories are validated before policy/hardware. Prior-bearing greeting/power/graph calls cannot silently complete, search or bypass a correct retry. Implicit unselected greetings may continue through requested context-aware model policy. First-turn staged-current records are not guessed to be genuine prior context. Existing native limits, privacy and task-field provenance limits are unchanged.


Source evidence reviewed2026-11-08: search fields must originate from one supported
result container; ambiguous/raw/inert markup cannot borrow neighboring text.
The bounded known-layout scanner is not an HTML sanitizer, general browser parser,
page fetcher, SSRF filter for arbitrary URLs or factual verifier. Search still uses
only its fixed endpoints with redirect rejection. Both local and cloud paths
refuse a complete evidence packet over12000 serialized UTF8 bytes with fixed413
before final model/credential access; they do not silently shorten it. Existing
privacy, selected-memory outbound veto, cancellation and total native-token limits
remain authoritative. This repair adds no source cache, clickable reference,
automatic URL retrieval, note write, provider endpoint or dependency. Source text
and URLs remain untrusted data; retrieval time proves no publication date/license.


Search outcome reporting reviewed2026-11-14 adds fixed enums, not raw exceptions,
queries, response excerpts or network diagnoses. `available` follows existing
whole-evidence admission; failed/unsupported acquisition cannot bypass the12000-byte
limit or authorize cloud fallback. Cancellation/shared-budget refusal is not an
empty search. Exact task identity, enum-only schema and public response/run scope
gate UI notices; they contain fixed text outside model output/history and the
strict source packet. No search adapter, proxy/startup change, retained telemetry,
credential resolution or private/selected-memory search is introduced.

Source inspection reviewed2026-11-08: normal common-worker metadata is a bounded
immutable projection of admitted snippets, never request/history/dependency/model
text, keys, interaction authority or project identity. Strict frontend schemas,
outer/packet task IDs, current/captured normal scope, private markers and explicit
project-response provenance rejection precede retention. Generation invalidation
precedes reset aborts and occurs even on unselected project transitions. Pending
and mounted data share65536 serialized UTF8 bytes; clear/reset revokes it. No
claim of secure heap erasure or classification of deliberately unmarked private
text follows. Details collapse alone retains the view; explicit clear disposes it.
URLs and hostile source strings use textContent only, with no active anchors,
HTML/Markdown, previews, fetches, clipboard, source-derived attributes, automatic
note loads/saves or browser persistence. Returned snippets and retrieval time
prove neither original page content/version/license nor factual truth. Private/
selected-memory results do not attach inspection metadata. Inspection-only limits
cannot downgrade generation's whole-evidence or native-context bounds. Both
code-only preview allowlists explicitly include the new frontend module.


Explicit source-to-note preparation reviewed2026-11-08: one existing-panel draft
requires a retained normal source lease and explicitly loaded pristine target.
No save/open/load/selection occurs on arrival or copy. Source and target
revocation clear the copied draft; unrelated manual drafts are not cleared by
source-only resets. Each note/source/hash edit revokes approval. Detached control
roundtrips refuse source normalization before touching the editor, and complete
field/serialized-record byte checks never prefix evidence. The conservative UI
metadata allowance can reject an actual near-boundary fit; backend validation is
authoritative. Method/time/title text is a retained assertion, not authenticated
page identity, publication time, reuse license or verified fact.

Controller callbacks are reentrant: captured payload/target plus checks after
beforeMutation and render precede transport. Final success is checked after
acknowledgement rendering too, so stale success cannot clear a newer target draft.
Revocation while an explicit save is
pending aborts its UI owner and discloses possible prior commit; reload checks the
durable state. No automatic rebase/retry/undo or cross-project publication is
introduced. Existing native/model/privacy/owned-process boundaries are unchanged.


Issued-worker correspondence reviewed2026-11-08: HTTP publication always supplies
complete disjoint graph/nongraph coverage. A domain-separated keyed digest binds
task ID and the browser's eight worker instruction/policy fields. No raw task,
private marker text, client 'original' object, key or reusable unsalted fingerprint
is retained or logged by this change. Private nongraph descriptions are exact;
only special graphs retain their existing semantic marker treatment. Mismatches
refuse before claim/active attachment/search/credentials/provider/native work and
leave the legitimate retry usable. Failed publication is atomic; original clock,
privacy token/history, memory reference and concurrency controls remain in force.
Maps clear with the existing key lifecycle; no secure heap-erasure claim follows.

This is supplied-plan correspondence under the existing local single-user policy,
not remote authentication: a fresh standalone request remains possible. It binds
initial requested lane/model/policy, not every permitted fallback executor or plan
semantics. Image bytes, dependency/result provenance and factual truth remain open;
mutable reserve/API keys remain governed by their own controls. Fixed errors omit
untrusted fields. Tests use public synthetic task/model transports only.

## Stop request boundary — 2026-11-08

[frontend/app.js](frontend/app.js) revokes the current turn's publication authority
before abort callbacks and uses its captured interaction/private token for the
existing scoped cancellation endpoint. Cancellation uses an independent bounded
signal and cannot affect a replacement interaction. Exact current draft/readers,
prior completed context and historical source/note leases remain; an interrupted
exchange never enters model history. Stop does not change privacy mode, storage,
provider permission or native reservation ownership. A successful cancellation
receipt is not proof of physical termination or data erasure. Actual-browser
tests separately require worker HTTP abort/disconnect before forwarding the
cancel POST, and test explicit cancellation between requests. Fixtures use only
synthetic public inputs and isolated temporary stores; no actual inference or
private user state is used.

## Image admission boundary — 2026-11-08

[frontend/imageAttachment.js](frontend/imageAttachment.js) admits whole canonical
base64 under five explicit declared MIME types and10MiB decoded bytes; no tolerant
decoder, suffix discard, conversion or guessed extension is used. The same parser
runs synchronously in browser and server; its frozen namespace is not a security
boundary against trusted local code. FileReader publication first checks reader
ownership and then exact declared MIME and byte length. Missing helper, invalid
replacement or malformed retained data cannot silently become a text-only send.
Fixed notices exclude filenames/image bytes. Private images refuse before UI
planning/consumption; effective private planning refuses before hardware/authority.
Backend malformed/unsupported/local-text images refuse before task claims, search
or credentials so a valid correct retry remains. The separate direct-private
no-external guard remains. Supported Gemini images always carry full inlineData;
text-only fallback remains forbidden. MIME/base64 validity is not actual decoding
or semantic correctness. This adds no blob store, outbound permission, persistent
fingerprint or image-byte commitment. Existing whole-body/deadline/native ledger
and privacy boundaries remain authoritative.

Production image planning reviewed2026-11-13: the text-only planner/validator no
longer splits an unseen image request. Existing private/selected-memory checks
precede the single intact cloud task, and original cancellation/budget/privacy
controls remain. This adds no image storage, outbound permission or native vision
capability. The plan still does not bind actual image presence or bytes; image
omission/substitution must not be described as prevented by this policy.

Issued image presence reviewed2026-11-13: HTTP publication always binds expected
image task IDs, and both claim routes supply trusted derived presence before task
consumption. Caller flags cannot stand in for parsed image data. The registry
retains only a copied bounded ID set; extra HMACs add no protection for these
Boolean expectations under the trusted local-code model. Private/graph image
publication refuses, mismatches preserve retry, and cancellation clears state
while retaining terminal refusal. This is no image authentication, secure erasure,
byte substitution prevention, remote user auth or actual vision-quality claim.

## Credential removal view identity — 2026-11-13

[backend/keyStore.js](backend/keyStore.js) conditions destructive removal on one
validated ciphertext snapshot revision and exact provider/index. Malformed
metadata refuses before credential I/O; stale409 refuses without migration,
encryption or replacement. Both provider masks and revision come from the same
captured bytes, including valid legacy migration. Corrupt data/missing or invalid
master keys retain prior failclosed preservation. Revision is an opaque digest
of ciphertext, not a reusable plaintext credential fingerprint or user auth.

[frontend/app.js](frontend/app.js) captures immutable provider/revision/generation
and ignores revoked buttons/late acknowledgements; a new key draft is retained.
A stale response cannot trigger automatic removal with a fresh revision. Only
masked strings render; no key/token/request content is logged or persisted by
this change. Actual tests use isolated synthetic encrypted stores. Existing
loopback/origin checks remain the access boundary. Single-process synchronous
comparison is not cross-process conditional-write safety; external writers and
file-pair durability require separate work. Client credential requests now have the bounded UI deadline and uncertainty
contract described under Credential client deadline and uncertainty below.

## Loaded-note Find boundary — 2026-11-13

Find in [frontend/projectMemoryPanel.js](frontend/projectMemoryPanel.js) only filters
the already loaded current project DOM. Query text is not sent, persisted, logged or
used as a regular expression; note and source strings remain inert text. Source IDs,
hashes and generated control wording are excluded from matching. Filtering never
grants selection or changes the whole-note byte budget, approval, source lease or
local-only policy. Hidden selected notes are disclosed as still active. Generation
resets clear query and cached searchable strings; busy/error states discard the
search projection. This is ordinary reference release, not secure memory erasure.

## Direct-cloud choice and local-only authority — 2026-11-13

An explicit cloud execution preference cannot override private session tokens,
current/history private markers, private ALS or selected local-only memory. Both
HTTP ingress and direct orchestration guard the applicable scope before native/
provider/search dispatch; HTTP rejects selected-memory conflicts before store
acquisition. Unknown tokens retain the privacy resolver's403 refusal. The strict
enum and mock/simulation conflicts use fixed errors without request content.

Cloud-only workers reuse the issued cloud hub/hint commitment and existing exact
history/image/shared-deadline/cancellation paths. The greeting shortcut respects
the explicit cloud hint; old unhinted ordinary greeting compatibility remains.
Cloud hint also vetoes local failure fallback even with known-light task metadata.
Normal-mode cloud-to-cloud provider fallback remains permitted. This is neither
provider pinning nor remote authentication; a separate standalone request can
omit the old interaction under the existing authority model. Browser UI controls
are convenience, with independent server refusal for malformed/stale callers.

## Credential client deadline and uncertainty — 2026-11-13

Key-management timeout aborts only the browser request; it does not undo a server
write. The client never automatically retries Add/Remove, clears the raw input on
uncertainty or reports a successful cancellation/rollback. Fixed recovery wording
and a store-wide mutation gate survive provider-view changes until a post-recovery
current list confirms a revision. The raw draft remains volatile in its existing
password input; no key/error cause is logged, persisted or sent to provider probes.
An informational old masked list cannot authorize removal. Browser Promise-race
settlement and existing view/mutation ownership prevent late publication, while
server conditional revisions remain the actual stale-removal protection. Client
recovery state does not establish server quiescence or a durable operation log.


## Unsupported model tool payloads — 2026-11-16

A native `stop` plus nonempty text previously allowed an unexecuted tool request
to be published as completed local text. Actual HTTP public synthetic regressions
reproduce that failure. Text-only local, NVIDIA and study consumers now refuse
non-null legacy function calls and nonempty/malformed tool-call fields, including
falsy non-null malformed values. Local and cloud errors use fixed codes/messages
without response content, function names or arguments; study finals are suppressed.
This grants no tool execution or semantic correctness.

Private execution remains unavailable without cloud/search on rejection. Ordinary
public fallback retains its existing permission policy and reports the actual
cloud executor when successful. Native termination, cleanup/quarantine and sole
capacity ownership are unchanged; a confirmed native stop remains separate from
a usable answer. No blanket reasoning-tag stripping or privacy waiver is added.

## Outbound permission repair — 2026-11-22

Configuration failure disables outbound dispatch. A saved interaction cannot widen current global restrictions. HTTP policy is bound before planning, survives rewritten tasks and fallbacks, and checks cloud permission before credential access. Explicit web=false and cloud=true remain distinct from private/local-only execution. The original prompt's common no-browse/no-cloud wording applies as a conservative veto; semantic recognition of every possible prohibition remains unverified. Private-mode and selected-note restrictions still apply independently. Raw provider exports are trusted code surfaces, retaining their existing diagnostic compatibility, global configuration guard and private/project-memory checks.

When a local worker fails under a cloud veto, it returns an unavailable task
with a fixed explanation and never resolves cloud credentials. Explicit cloud
requests denied by policy still receive the permission error.

The Sandbox preview applies outbound vetoes and returns no execution receipt
or new private session token. Live HTTP planning takes hardware telemetry from
the host. Legacy standalone workers still apply their own allowlists and
runtime admission.

Relevant CPU sensor uncertainty blocks a safe-temperature claim. Generic ACPI/GPU readings are excluded as CPU evidence. On Linux, the kernel Intel package sensor exposed as the exact x86_pkg_temp thermal-zone type is also a measured CPU source. The hottest verified reading wins; invalid readings from a recognized CPU zone refuse rather than falling back to a cooler sensor. Synthetic multi-sensor regressions do not qualify Windows or any physical hardware. Ordinary owned-runtime matching requires explicit six-thread argv; unowned ordinary endpoint reuse remains a preexisting qualification limitation. Explicit node:crypto import removes dependence on global Web Crypto for tool reservations.

## Candidate staging and evidence sufficiency — 2026-11-22

The historical routing review preserves hardware refusal through specialist
selection and rejects unauthorized plans before HTTP success headers are sent.
Cancelled waiters no longer consume queue capacity; active cancellations retain
serialization until cleanup completes, with per-caller async policy scopes.
At the routing-only checkpoint, native authentication and uncertain-cleanup
recovery were still open. The later authenticated-native-lifecycle section below
supersedes those implementation findings. Port-3000 controls never substitute
for native access protection; no unowned-process kill or unsafe clearing is added.

Required web tasks refuse absent usable evidence before local or cloud model dispatch. An explicit Local only choice and separate web consent bind existing server interaction rights; UI acknowledgement must precede draft consumption. Conservative snippet admission is not factual verification.

Cold installation requires an external expected manifest hash, a fresh private destination outside recognized data/Git roots, stable bounded source reads and re-pinning of the manifest snapshot used for path selection. Destination validation allows only the installer's exact owned marker before removing it as publication. Interruption retains a blocked generation; no runtime ownership or user data is copied. Source changes, hostile entries, incomplete copies and bad pins refuse without replacing an existing installation. Marker detection uses lstat and fails closed on unexpected errors, including dangling links. Same-version recovery and credential-pair restoration use public temporary data in tests; original stale-owner and cross-version data recovery remain unresolved.

Cold model verification is mandatory before the shell's runtime stop/launch, including companions and the already-resolved path/hash tuple. Regular one-link model files are read through a single stable descriptor with no final symlink following; header/hash and final pathname metadata must match. This assumes trusted local storage between verification and native open and is not an immutable descriptor handoff. The verifier is guarded against its shell parent's death. Runtime holds, existing budget and thermal admission remain authoritative. No actual model was promoted by these software checks.


## Authenticated native lifecycle — 2026-11-22

This supersedes the earlier port8080/TERM-only implementation findings for the
reviewed source. The launcher supplies a per-instance strong API-key-file,
localhost-origin policy and no web UI; inherited LLAMA_* environment options
cannot append alternative keys. Empty/malformed, changed, linked, symbolic or
insecure key files refuse authorization. Keys never enter argv, environment,
frontend, HTTP responses or diagnostics. Backend requests include authorization
and refuse redirects; unowned or changed execution identity prevents dispatch.
The native server's health endpoint remains public and cannot authorize work.
Bearer protection covers other users/accidental local clients and browsers
without the key, not a malicious owning account able to read its0600 file.
Retired private runtime key files are not automatically erased in this batch;
keys are never reused and no broad cleanup is authorized.

Cleanup/recovery consumes the retained original identity. The portable contract
requires positive original-exit evidence; the Linux adapter alone handles pidfds
and bounded TERM/KILL. A signal request, closed HTTP connection, elapsed timeout,
changed PID file, healthy replacement or unsupported adapter cannot release a
reservation. Missing Python/API, permission errors and failed exit observation
retain quarantine. New ownerless dispatch is prohibited; legacy null-owner holds
cannot be safely recovered by inventing a new owner. Existing owned-exit recovery
can be retried through releaseIdleLocalRuntime. This controls one trusted native
server process, not arbitrary forked descendants. Dedicated guard parent-death
protection remains an independent fail-safe.

The pinned b12342 empty-model diagnostic verified actual401/no-key and wrong-key,
200/authorized empty inventory,403/hostile-origin and native exit through the
new platform adapter. It loaded no weights and generated no answer. This does
not qualify production binaries, large-model timing, real thermals or Windows.
Older builds may reflect origins differently despite the same CLI flag; native
qualification must check behavior rather than infer it from flag presence.

## Native planning schema boundary — 2026-11-23

For a live model split, the server binds task dependencies and final task
identity at publication. Before claiming a worker, it checks the original
conversation envelope and each required output in issued order. It retains
only keyed digests and lengths during the interaction, and clears the receipts
on final claim, cancellation or expiration. Missing and changed material is rejected before provider
dispatch. Supporting outputs remain untrusted content for the answering model.
The same outbound and native resource checks apply to the final task.

A planning lease that closes before publication releases its interaction
slot and clears its key and receipts. Published terminal interactions keep
their existing cancellation and replay behavior through the original deadline.

The static schemas in [backend/planningResponse.js](backend/planningResponse.js)
are chosen only for validated planner/validator invocation purposes. Request
text, task descriptions and generic worker JSON options cannot supply a schema
or select a planning purpose. The decoder permits negative validation, zero
confidence, cloud hints and web requirements; it grants no permission and does
not replace post-generation dependency checks. Worker response formatting is
unchanged. The validator's required field names are now explicit in its prompt.

Grammar validity is not evidence that the model preserved original intent.
Making malformed responses executable can expose semantic errors previously
hidden behind parsing failures. Whole-answer grading and permission/privacy
tests remain required; the uncalibrated model confidence is not a correctness
certificate. Native lifecycle, private planning refusal, selected-memory policy,
resource floors, cancellation and production runtime holds are unchanged.
