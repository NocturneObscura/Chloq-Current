# Exact-source Windows software preview experiment

This source-only candidate follows 7d9e8635. It changes the app prerequisites
only when the host is Windows and the exact private software preview flag is
set. It hard-denies both outbound paths and doesn't run optional WMI diagnostics.
No Windows local inference, temperature claim, or model reservation is enabled.
This disposable build refuses to save project notes or provider keys.

Run the policy and manifest tests:

```sh
node --experimental-vm-modules --test experiments/windows-software-preview/policy.test.mjs
```

The bootstrap is a template, not a built EXE. A future private build must pin the
actual source revision and Node distribution/notice, and package the pristine
allowlisted files with no replacement assets. Native verification must inspect
the staged files against that same manifest, not require a test-only handler
marker, and independently check loopback, cloud refusal, Stop, cleanup and
restart. A hosted Windows success is not a clean consumer Windows or inference
qualification. Keep this branch and its artifacts private.
