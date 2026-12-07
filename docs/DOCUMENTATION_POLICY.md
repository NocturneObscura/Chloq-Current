# Documentation review and enforcement

Reviewed: 2026-10-09. Canonical references are [../AGENTS.md](../AGENTS.md),
[../ARCHITECTURE.md](../ARCHITECTURE.md), [../SECURITY.md](../SECURITY.md) and
[../WORKFLOW.md](../WORKFLOW.md). Read those first; then verify the relevant code.
Historical records remain preserved and are not silently rewritten as current truth.

## Automated gate

[../scripts/check_documentation.mjs](../scripts/check_documentation.mjs) is a
read-only check, called by `npm run docs:check` and before the existing `npm test`
suite. It requires the canonical documents and their major sections, validates
local file links, inventories canonical backend/frontend modules, checks that
each inventoried module is referenced by architecture/security/workflow, and
compares reviewed source SHA256 fingerprints in
[documentation-baseline.json](documentation-baseline.json).

The baseline also tracks configuration and the owned native launcher/guard plus
runtime quarantine policy, the shared asset-path shell bridge and the
code-only preview builder/verifier/launcher/allowlist and the paired-inference
adapter/read-only preflight. It does not hash models, credentials, vaults, user
conversation exports, Git internals or private request content. No background
scanner, Git hook, remote CI, new security policy or source auto-rewrite is installed.

The explicit one-project preservation CLI is also fingerprinted; its production
capture/writer modules are included in the ordinary backend inventory. Delivery
allowlists include the inert exporter, never an actual exported project.

The explicit historical-import CLI is fingerprinted too. Shared pure schema,
path and importer modules are inventoried/reviewed as production dependencies;
predicate extraction cannot silently loosen normal save/catalog behavior.

The opt-in resource-profile supervisor and in-container probe are fingerprinted
as developer tooling. They are not added to the preview delivery allowlist.

## When code changes

1. Inspect the check's drift report and review the actual source diff.
2. Update architecture/security/workflow for the changed contract, or explicitly
   justify in the handoff why a reviewed implementation-only change leaves the
   documented contract unchanged. Update relevant regression tests.
3. Update only the affected baseline entries' `sha256` and review date. Obtain
   a hash with `sha256sum backend/example.js` (substitute the actual changed path).
   For additions/removals, update the inventory and document their role.
4. Run the check and appropriate suites. Apply the same reviewed documentation
   and baseline updates to the mirror while preserving unrelated module differences.

Do not blanket-refresh hashes to silence failures. A fingerprint proves equality
with reviewed bytes, not correctness of the code or prose. The gate cannot
determine whether an explanation is complete/true or force every AI to comply.
Manual review and runtime tests remain required. Deliberately running a narrower
test directly can bypass the npm gate; do not represent it as a full passing suite.

## Freshness and evidence

Each canonical document records its review date and scope. A later change can
invalidate its claims even if a historical evidence report still exists. Link to
dated findings instead of presenting old measurements as live facts. Never equate
mock/deterministic checks with real model quality, or a proposed design with an
implemented one. Keep release acceptance explicitly incomplete until its gates pass.
