# CHLOQ 3.0

CHLOQ decomposes a prompt into tasks, chooses local or cloud execution, and combines successful results. It is a single-user Linux prototype with a browser frontend and a Node HTTP backend.

The repository root is the active checkout. `CHLOQ 3.0/chloq/` mirrors this version; `CHloq 2.0/chloq/` and the historical root modules preserve earlier work. The active implementations live in `backend/` and `frontend/`.

## Run the browser app

From the active repository root, use [Node.js 24 LTS](https://nodejs.org/en/about/previous-releases):

```sh
npm run check:web
npm start
```

Open http://127.0.0.1:3000 in a browser on the same computer. Stop the app
with Ctrl+C in that terminal. The app has no npm runtime dependencies, so
you do not need `npm install` to run it. No EXE, installer, or hosted server
is required. If the port is in use, set the `CHLOQ_PORT` environment
variable to another free local port and open the address shown at startup.

This starts the **local browser app**, not a publicly hosted service.
Choose **Local only** to deny web search and cloud fallback for a request.
For a software-only check, send **Hello** in a fresh conversation: the reply
comes from the built-in local greeting, not an AI model. Real local answers
need a separately verified runtime/model and supported host; see **Model
setup** below. A browser shell running on Windows does not qualify native
Windows inference or durable note storage. Keep the backend on loopback;
do not expose it through port forwarding or a public reverse proxy.

## Canonical engineering references

Start with [ARCHITECTURE.md](ARCHITECTURE.md) (current components and request flow),
[SECURITY.md](SECURITY.md) (controls, threat model and limits) and
[WORKFLOW.md](WORKFLOW.md) (implementation, testing and acceptance).
[AGENTS.md](AGENTS.md) gives AI-agent working instructions.
`npm run docs:check` checks reference/module coverage and reviewed source drift;
`npm test` runs this gate first. See [docs/DOCUMENTATION_POLICY.md](docs/DOCUMENTATION_POLICY.md).

## Model setup

Requires Node 18.19 or newer, Bash, curl, flock, and a llama.cpp executable supporting `serve`. On Linux, the default is `.local/bin/llama` under the current user's home. Set `CHLOQ_LLAMA_BIN` to an absolute path to a reviewed executable if it lives elsewhere. This lookup does not enable Windows native inference.

Start with the read-only setup report:

```bash
npm run --silent doctor -- --json
npm run doctor -- --profile app
```

The default local report exits2while integrity, qualification or execution
readiness is unestablished; invalid input exits1. `--profile app` can exit0for
Linux/Node/configuration prerequisites even with no installed model. This does
not qualify local inference. The report never launches a runtime, downloads a
model, contacts a provider, reads credentials or changes configuration.

Set `CHLOQ_LLAMA_BIN` to the reviewed executable and install/verify the selected
pinned model and all required shards separately. `CHLOQ_MODEL_DIR` now sets one
absolute model directory shared by downloads, registry, verifier, doctor, launcher
and ownership checks. Both environment paths must be explicit, absolute and
nonempty when set; no implicit PATH/tilde search or automatic model selection.
Keep assets separate from source internals, project notes and credentials.
Downloads verify every manifest hash before installing each file. The legacy
base profile still downloads several tiers; nothing is downloaded by doctor.
A download, GGUF header or coherent path is not model/runtime qualification.

After setup and the separate applicable qualification checks:

```bash
npm run models:verify
npm test
npm start
```

Open http://localhost:3000. The backend binds to loopback by default. Configure providers in `backend/config.json` and local tiers in `backend/models.json`. Ollama is a legacy alternative, not required for the active llama.cpp build.

Gemini keys can be saved through the UI. NVIDIA keys already stored in the keystore are used for text fallback. Environment variables `GEMINI_API_KEY`, `GOOGLE_API_KEY`, and `NVIDIA_API_KEY` are also supported.

Credentials live outside Git in `~/.chloq/`. They use AES-256-GCM with a random private `master.key`; the directory is mode 700 and credential files mode 600. Existing machine-derived stores migrate after successful decryption. Back up both `keys.enc` and `master.key` together; a missing master key blocks credential access rather than overwriting the store.

## Execution and safety

All llama.cpp calls, including decomposition, validation, workers, and fallback, share one bounded queue. Only one request performs local inference at a time. Request RAM remains reserved until completion or failure. The model unloads after two idle minutes.

Local admission uses physical available RAM and model/request estimates. Free zram is not counted as extra physical RAM. Unknown CPU temperature or a reading at/above the configured limit blocks local inference; the default and hard ceiling are 85°C, and lower configured limits are allowed. Active inference checks temperature and available RAM every two seconds and aborts if the temperature gate fails or available RAM falls below 900 MiB. These estimates and polling reduce risk; they are not OS-level resource limits.

9B requires explicit `allow9B` opt-in and sufficient memory. It can be selected for designated high-complexity reasoning tasks; opt-in never overrides hardware admission. This laptop may reject larger tiers even when their files are downloaded.

Provider calls have deadlines. Text tasks can fall back between providers and local inference. Image tasks require a vision-capable Gemini call; the current NVIDIA/local adapters do not receive images, so an image task remains unavailable when vision execution fails.

The frontend shows failed tasks and blocks dependent synthesis. It does not substitute invented successful output. Routing scores are heuristics, not actual reserved RAM percentages or calibrated probabilities.

## Interfaces

The **Project notes** panel can explicitly save, inspect, correct and delete
sourced notes on this device across clean restarts. It starts unloaded; private
conversations cannot use it. Closing hides notes; **Forget project** deletes its
saved notes and copied sources. Explicitly select whole approved notes to start
a local-only chat with visible project/revision/source provenance. Closing the
panel keeps its metadata-only selection; changing/removing selection, changing
project/privacy or editing the selected project starts a fresh conversation.
No automatic selection or transcript archive is added. A fitting note still needs
an admitted qualified local model; software fixtures do not prove useful recall.
See [docs/PROJECT_MEMORY.md](docs/PROJECT_MEMORY.md) for controls, storage and
recovery limits. This is separate from the temporary chat history described below.

- `GET /api/metrics`: measured hardware readings and sources.
- `GET /api/models`: model files, admission state, and active reservations.
- `POST /api/orchestrate`: produce a task/dependency plan.
- `POST /api/execute-task`: execute one task; inspect `execution_status` (`completed` or `unavailable`) as well as the HTTP status.
- `/api/keys/add`, `/api/keys/remove`, `/api/keys/list`: encrypted storage with masked listings.
- `POST /api/project-memory/{list,save,delete,disable}`: explicitly approved normal-mode local records.

Cloud work may run in parallel; local work is serialized in the backend. The browser coordinates dependency groups. Results currently arrive as complete responses; the separate streaming module is historical scaffolding.

## Verification and remaining features

Private local-only text conversations are available through the header toggle or
`#private`. Cloud fallback and external search are forbidden; insufficient local
capacity produces a refusal. See `PRIVACY_BOUNDARY.md` for enforcement and limits.
This is not yet an encrypted Privacy Folder or PIN-protected vault.

Architecture decisions and open design questions are recorded in
`ARCHITECTURE_INTENT.md`. Repair coverage, including untested branches, is tracked
in `REPAIR_TEST_COVERAGE.md`. Remote binding is refused even if CHLOQ_HOST is set;
the supported listener is 127.0.0.1 only, with local Host/Origin checks.

`npm test` exercises the canonical backend, encrypted-store checks, and regression tests for concurrency, reservations, timeout recovery, idle cleanup, input validation, hardware limits, provider/image fallback, frontend dependency failures, and process ownership.

Laya is a shadow heuristic with uncalibrated confidence. Session-file memory, Obsidian vault promotion, encrypted private-file storage and PIN locking remain separate planned features. Current chat history is bounded browser memory and disappears on reload. Answer accuracy still requires evaluation; a completed provider response does not establish factual correctness.

See `RELIABILITY_REPAIRS.md` for this repair pass.

## License

Personal project — all rights reserved unless stated otherwise.

## Code-only local preview package

After committing the reviewed implementation, build the explicit Git HEAD
allowlist with `npm run package:build -- --out /absolute/new-directory`.
Uncommitted changes are excluded. The fresh directory contains a reproducible
archive, its unpacked payload and a build receipt with archive/manifest hashes.
Verify a fresh payload with `npm run package:verify -- --directory PATH
--expected-manifest-sha256 HASH_FROM_RECEIPT`. Checksums are not publisher signing.

See [docs/LOCAL_PREVIEW.md](docs/LOCAL_PREVIEW.md) for exact scope and startup.
No model/runtime, credentials, notes, logs or old source versions are bundled.
This is software-preview packaging, not a qualified beta, installer, live updater
or data rollback system. Keep current data and operational ownership evidence.
