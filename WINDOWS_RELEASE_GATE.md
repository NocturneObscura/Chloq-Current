# Windows release gate (not yet passed)

Run `node scripts/smoke_app.mjs` on Node 18.19+ from a normal checkout. The manual
[Windows app smoke workflow](.github/workflows/windows-app-smoke.yml) uses a
Windows-hosted runner; it is a source-app check, not an executable check. It
starts only the app's own Node process on loopback with an isolated temporary
profile, does not load models or send requests to a cloud provider, and waits
for that process to exit. It passed on Linux and on a Windows Server runner.

Before shipping:

1. Run full software tests in a clean checkout and qualify saved-note fidelity
   and routing with real local inference. Freeze rules and answer keys first;
   compare the same model and budget. Require strictly correct output and prove
   there is no unintended network egress. The Linux cloud smoke cannot prove
   those properties for native inference.
2. Implement owned Windows model lifecycle with no unowned startup interval.
   Test start, immediate stop, worker crash, timeout, descendants, restart, and
   an unrelated process that must remain untouched. Require a Windows runner
   receipt, then validate on a consumer Windows device with real thermal and RAM
   behavior. Current native launch/termination and release packaging are Linux-only.
3. Build the Windows executable last. Test it in a fresh Windows user profile
   with no preinstalled Node, positive and negative assets cases, the Stop
   path, clean shutdown, and restart. Record Windows version, architecture,
   application revision, public checksum, and any signing status.
4. Before changing visibility, audit the entire new Git history and reachable
   branches/tags for credentials, private records, third-party content, and
   product material not intended for publication. Keep the original repository
   private and untouched. Add the requested all-rights-reserved notice, then
   make only this repository public after the release checks pass.

## Verification so far

- [Windows source smoke passed](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47899562408)
  on `9ee89f8` after fixing CRLF checkout drift. That run checked source documentation,
  app startup, loopback, Local Only deterministic greeting, malformed-request
  refusal, and owned Node server exit. It did not start a native inference worker.
- Linux VM, Dec 8, 2026 (IST): on exact source commit
  `77cfa0d05330796421aa89c16e8fe9d5f7707f22`, Node v24.22.3, `npm test`
  exited 0 (final Node suite: 1,278 passed; zero failed or skipped).
  `node scripts/smoke_app.mjs` also passed: source startup, UI assets,
  cloud denial and graceful Node exit. The verified Git checkout and a
  disposable profile with Git-free temp ancestors were required; earlier
  non-isolated runs failed. No storage guard or test assertion was changed.
  This verifies Linux software, not native inference or the Windows executable.
  The [separate GitHub-hosted Linux run](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47899570657)
  was still queued when checked.
- [Experimental Windows process probe](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47899701764)
  is separate from the app. Treat its outcome as OS-mechanics evidence only.

- The updated smoke at `266be80` passed nine Linux runs, including eight concurrent
  runs. The test also refused a cloud request with cloud and web disabled,
  checked required UI assets, and required a graceful Linux Node exit. Removing
  a required UI module made the smoke fail. These new checks have not yet run
  on Windows.

## Private experiments and what to do next

These commits are evidence, not release qualifications. Do not merge the
experiments just because tests are green.

- Saved notes: the [typed HTTP experiment](https://github.com/NocturneObscura/Chloq-Current/commit/e17377bd55fb255b7348d34dca88ac9abbf8ba53)
  returned the exact strict-bound result from the real local disk store.
  Fourteen focused checks and the complete Linux suite passed. It needs an
  explicit approved structured pair; it does not answer arbitrary prose.
  The [separate model diagnostic](https://github.com/NocturneObscura/Chloq-Current/commit/4375a20f85f4727813872eb684b42cb0acc2035d)
  guessed on both clarification cases even when note text was omitted.
  Do not use model-drafted focus rules as authority.
- Windows: the [cross-build receipt](https://github.com/NocturneObscura/Chloq-Current/commit/e0f2fef2972a55fe2ea8688aebeb9993fc1d38be)
  proves reproducible x86-64 PE linking for the inert fixture, not model
  process ownership or installation. Reuse the native workflow result when
  it appears, then test controller death, cancellation and suspend on Windows.
- Cold routing: the [planning-slice experiment](https://github.com/NocturneObscura/Chloq-Current/blob/5ee0ea724715791a9b4a71b991a4c5a1f89a41fb/experiments/offline-intact-definition/PLANNING_SLICE.md)
  now distinguishes slice timeout from baseline. Eleven comparator checks
  and two real HTTP app checks passed with the planner stubbed. The app
  refused without publishing a plan or sending anything outbound. Next
  measure the same model and questions through the actual native app on
  a host that meets unchanged hardware and process-ownership requirements.

## Native Windows receipts (Dec 8, 2026 IST)

- [Windows owner-death run 47985177256](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47985177256)
  at `7b1b1e8` used Windows Server 2025 and passed both exact receipts:
  explicit close (before resume, running descendants, retry and unrelated
  canary) and forced controller exit (suspended child and running tree,
  retry and unrelated canary). This qualifies the separate inert fixture
  for these scenarios, not integration with model startup or Windows sleep.
- [Windows app launcher run 47985494771](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47985494771)
  at `fb3ed52` started the real opt-in preview launcher on Windows Server
  2025, served local assets, refused a disallowed cloud request and confirmed
  the owned Node process exited. It tested neither a model nor an app EXE.
- [Linux-hosted readiness run 47985669268](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47985669268)
  at `e1f3246` executed the real read-only preflight with zero model calls.
  It observed available RAM, but no CPU temperature. The old workflow also
  checked a cgroup root file whose absence is not proof that cgroup memory
  observation failed. The [read-only diagnostic repair](https://github.com/NocturneObscura/Chloq-Current/commit/3db643889ab8b8063545fd979e2313341719e584)
  now reports the application's actual memory-constraint status. That hosted
  runner does not close the real-model gate; do not supply invented telemetry
  or use a diagnostic runtime to pass it.

The old queued attempts were not restarted. Use the Windows receipts to
inform app-owned process integration and consumer Windows qualification;
do not treat the preview as packaged Windows inference or clear the
publication gate based on fixture output.

### Node/controller integration seam (diagnostic)

[Windows run 47987716336](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47987716336)
at `a6d3e0e` proved the inert Node-to-Win32 bridge on Windows Server 2025:
explicit Stop, forced Node death with a suspended child, forced Node death
with a live child and descendant, and a fresh successful run. All four
completed with a live unrelated canary and zero active processes in the
verified job. Earlier revisions did not pass. The repaired test uses
independent receipt capture and a detached diagnostic-only helper that
still retains its own kill-on-close job; arbitrary runtime commands and
production admission are not enabled.

Next: design the Windows production runtime identity and authorization
adapter around positively verified original ownership and job drain, while
preserving the shared ledger and native qualification gates. Windows sleep,
actual local inference, a fresh-profile app EXE and publication are untested.

## Public history review: preliminary only

At `266be80`, the private repository had three branch heads and no tags. The
inventory walked all 14 distinct reachable commit trees, with 575 distinct
blobs. A pattern scan of 69 documentation and text-data versions found no
matching standard token or private-key signatures. It did flag a historical
machine-local path and references to an internal development branch. Historical
references need review even if removed from the tip; changing the tip alone
does not remove them from Git history. Remaining work: manually examine
flagged context and metadata, scan the remaining blob contents, and verify the
provenance and redistribution terms for anything actually shipped. These
preliminary checks do not clear a public visibility change.

The next pass scanned all 579 readable unique blobs across the three branches
and 16 reachable commits, with no tags, at main `62a578e`, offline experiment
`3af148d`, and saved-note experiment `850b17c`. No standard token, private-key
header, or private share-link pattern matched. This is a pattern scan, not a
guarantee that no sensitive material exists. It found machine-local paths in
historical docs, scripts, and test fixtures. Commit author/committer metadata
also includes personal email addresses. Do not change visibility until that
metadata and the historical material are cleared for public viewing. Editing
only the latest files does not change earlier commits. The npm runtime
dependency list was empty at this snapshot, but distribution rights and notices
for the Node runtime, llama.cpp, model files, and any executable payload remain
separate unverified release checks.
