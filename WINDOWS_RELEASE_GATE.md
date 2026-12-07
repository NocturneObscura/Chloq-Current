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
- The Linux VM passed the changed RAM-display and cgroup regression tests and
  the startup smoke. Its full software suite was not green: many storage tests
  intentionally refused the VM's Git-marked temp ancestors. No storage guard was
  disabled. [Clean-checkout Linux workflow](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47899570657).
- [Experimental Windows process probe](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47899701764)
  is separate from the app. Treat its outcome as OS-mechanics evidence only.

- The updated smoke at `266be80` passed nine Linux runs, including eight concurrent
  runs. The test also refused a cloud request with cloud and web disabled,
  checked required UI assets, and required a graceful Linux Node exit. Removing
  a required UI module made the smoke fail. These new checks have not yet run
  on Windows.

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
