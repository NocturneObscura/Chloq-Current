# Private execution boundary

## Use

Select **Private conversation — local only** before entering sensitive text, or
start a prompt with `#private`. This begins a separate in-memory conversation.
Changing modes clears chat history, drafts, images and displayed task results.
Mode switching is disabled while a request is running. Private responses are not
saved as conversation files or automatically promoted to any vault.

Explicit project records reviewed2026-11-02 are normal-mode data, separate from
private conversations. Their panel never opens storage in private mode; a private
transition closes it, clears note/source drafts and rejects late normal replies.
All record commands guard sticky/invalid tokens, async-local private scope and
new note/source markers before their lazy store. Sources/URLs remain inert.
Closing only hides records; explicit Forget deletes retained normal project
notes/sources. A previously committed normal save is not undone by aborting its
reply. Notes are not automatically attached to chat or promoted from transcripts.
See [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md).

Private planning returns one local text task, not the normal multi-stage/cloud
planner. It deliberately skips model decomposition, web research and Laya.
Execution always rechecks actual model availability, RAM and temperature. If
local execution cannot safely run, it refuses; it never relaxes safety or sends
the request elsewhere. Images and explicit external-search tasks are refused.
The private assistant has no current-information lookup capability.

## Enforcement

- Private orchestration and execution branch before credential reads and normal
  provider/search/fallback code. A random server-issued token binds subsequent
  requests to private mode even when a request asks for cloud or sets its flag
  false. Tokens expire after 12 hours of inactivity or a backend restart; unknown
  tokens fail closed. The token must accompany derived requests.
- The backend also recognizes `#private` in prompts, task descriptions, prior
  task input and supplied conversation history. Keyword detection supplements
  explicit policy; it is not reliable automatic sensitive-data classification.
- Async-local private fetch scope allows only six named llama.cpp paths on
  http://127.0.0.1:8080: `/health`, `/v1/models`, `/v1/chat/completions`,
  `/apply-template`, `/tokenize`, `/props`. Redirects are refused. Search and the native
  NVIDIA adapter independently reject calls from that scope.
- Private execution requires a verified CHLOQ-owned llama.cpp process with
  logging disabled. A preexisting runtime without the required flags is refused;
  wait for idle shutdown or restart it normally with the updated launcher.
- Private tasks bypass outcome logging; errors returned by this path are generic
  and do not include prompt or runtime-error text. No private search query is
  constructed. Session tokens contain random bytes, not prompt content.
- The UI sends no API key on private task requests. Unsaved keys no longer go
  into browser storage. Saving a credential still explicitly uses the encrypted
  keystore. Previously stored browser keys are removed during initialization.
- Fonts and scripts no longer load from third parties. CSP restricts browser
  connections and assets to this origin (images may be local data URLs), disallows
  framing and plugins, and responses use Cache-Control: no-store.

## Evidence and limits

The real laptop/browser smoke test produced the expected private refusal because
available RAM was below the cold-load budget. No browser errors were observed.
This verifies the real refusal path, not successful real-model private inference.

Privacy regressions exercise the actual child HTTP server and frontend controller
with simulated local inference. The HTTP fixture audits every attempted fetch;
private success and failure cases may contact only local llama.cpp. A deliberately
broken credential store remains untouched. Tests cover cloud-request override,
local failure, image/search refusal, token downgrade and unknown-token rejection,
marker propagation, network allowlisting, redirect policy, logging suppression,
history separation and omission of API keys.

This is an application boundary, not an OS network sandbox or a fully encrypted
Privacy Folder. It assumes trusted local code/runtime and an uncompromised user
account. It does not authenticate against other local processes, guarantee secure
RAM/swap/browser-cache erasure, prevent screenshots/extensions, or protect files
elsewhere on disk. Model cache state can remain in RAM until idle shutdown.
Never re-send private text in a newly created normal conversation: the server
cannot infer provenance after a caller deliberately discards all privacy metadata.

PIN locking, encrypted private document storage, private file retrieval, retention
controls and permissioned Obsidian promotion remain separate, unimplemented work.
No private content should be placed in experiment datasets, source files or Git.

Removing CDN dependencies means the UI currently uses system fonts and a safe
basic text/Markdown renderer; advanced KaTeX rendering is not bundled. If rich
rendering is restored, vendor and audit assets locally rather than loading CDNs.
