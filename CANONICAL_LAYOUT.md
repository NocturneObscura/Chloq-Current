# CHLOQ canonical runtime layout

For the complete current code map, read [ARCHITECTURE.md](ARCHITECTURE.md),
[SECURITY.md](SECURITY.md) and [WORKFLOW.md](WORKFLOW.md). Historical intent and
conversation reconstructions do not replace these code-linked references.

Only these paths are used by the assembled application:

- `backend/` — server, orchestration, routing, model/runtime and security logic
- `frontend/` — browser interface
- `scripts/` — model download, verification and runtime launch tools
- `backend/config.json` — active configuration
- `backend/models.json` — active model registry
- `models/` — local GGUF weights

`package.json` starts `backend/server.js`. Files at the project root, `public/`, and files named `*- Copy.*` are historical snapshots and must not be edited as active implementation. They remain only to preserve provenance while the old project is being reconstructed.

Before treating a model as authentic, run `npm run models:verify`. Before shipping a code change, run `npm test`.
