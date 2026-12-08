# CHLOQ proposed public-source boundary
Private planning note. Not an approved public manifest or a license grant. No release or visibility change.

Based on the code-only preview of `38de14867ff588f5bb4d9cdaf8ecd55a9703d8bb`. That exact allowlist contains 86 backend files, 8 frontend files, 16 scripts, 1 document and 1 source package descriptor. The private artifact expands to 113 entries. It is **not** itself the proposed public snapshot.

## Keep infrastructure details out of the public tree
- Omit real infrastructure configuration and inventory: provider credentials and secret stores; private endpoints, addresses and account identifiers; deployment and CI configuration, runner details, infrastructure state and operational logs.
- Omit research weights, notes, backups, raw traces, transcripts and Git history. Do not copy the working repository to public visibility.
- Keep server/runtime/ops paths out of the first public candidate until a separate review can identify what is generic code versus what reveals the setup. Don't bundle encrypted versions of the withheld files. Keep them in the existing private repository, with least-privilege access and MFA; if an owner-only offline backup needs encryption, use established tooling and a separately stored recovery key. Do not request or store plaintext passwords in the project or chat.
- The current UI references 10 endpoint strings across two files (8 distinct references in `frontend/app.js`, 2 in `frontend/projectMemory.js`; per-file counts only). They are relative browser routes, not actual public deployment addresses. If publishing an infrastructure-free demo, replace live backend calls with explicit mock data or an independently reviewed interface. Never treat route hiding as access control.

## Public and private are distinct products
- Possible public source: a curated static demo, generic docs and examples with fake values, or generic code after review. Source-only demo must be clearly labelled; not a claim of local model inference. Use a fresh history-free distribution surface, and place MIT only on the approved public bytes after the alpha prerequisite is satisfied.
- Full browser alpha: preserve existing local Node architecture and private package; any exact local package containing Node source gives its recipient the means to read it. A frontend-only demo does not run the private orchestrator. Don't ship a public decryption key or auto-unlock secret in the app. Don't move execution to a public backend or change privacy defaults to conceal source.
- Pre-public checklist: review the exact candidate path-by-path; verify fresh manifest, no history or archive nesting, secrets/URLs/account-identifiers scan and human review of all docs/examples, run demo in an isolated fresh browser, and confirm the exact final scope and license. Check both repository visibility settings stayed private until release.
