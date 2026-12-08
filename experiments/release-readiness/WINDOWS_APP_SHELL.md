# Experimental loopback Windows app shell

This branch separates Windows **software-shell prerequisites** from
Windows native inference and from actual packaged execution. The existing
source smoke calls the server directly; the packaged launcher calls
`doctor --profile app` first. Without this change, that prerequisite
observation rejects Windows even before serving the UI. The default
behavior remains unchanged. Set `CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL=1` only
in a controlled Windows test profile on this branch.

With the exact opt-in value, `win32` and the app profile allow the same
prerequisite-only report as Linux. Loopback, supported Node/configuration
and all existing checks apply. The local inference profile, Windows
native launch and termination, runtime identity holds, data and outbound
rules are unchanged. The opt-in does not admit any model or acquire RAM,
and does not enable the Linux-only package builder/installer on Windows.

## Native test to run later

From a verified Windows source checkout and fresh disposable user data
directories, with a reviewed Node binary already on that runner:

1. Leave the flag off and run `node scripts/doctor.mjs --profile app --json`.
   It should not say ready on Windows. Set the flag exactly to `1`, then
   run again. Require `scope: application_prerequisites_only`, `ready: true`,
   `localInferenceReady: false` and `reservationAcquired: false`.
2. Without changing that environment, run `node scripts/doctor.mjs --profile local --json`.
   Require no native readiness. Run the normal Windows process ownership
   tests independently; this software probe cannot replace them.
3. Start `node scripts/start_local_preview.mjs` with the opt-in, loopback
   and a disposable profile, then verify UI assets, no model invocation,
   deterministic greeting, outbound-policy refusal and owned app exit.
   Require a native runner receipt; a Linux unit test with `platform:'win32'`
   is not that receipt.

No packaging, executable build, public release or rights change was
performed. See [packaging boundary](PACKAGING_BOUNDARY.md).

Validation in Linux: pre-change regression failed as expected; 20 focused
checks, all 1,280 final Node tests, and the default Linux startup smoke
passed. Windows prerequisite input was simulated; no Windows run occurred.
