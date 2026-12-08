# Windows controller-death probe (not run on Windows yet)

This private experiment extends the **inert process fixture** only. The
existing no-argument command keeps checking intentional job close before
resume and for a running tree. The separate `--owner-death` command adds:

- Force an exact controller to exit after its child is assigned to the job
  but before the child resumes. The child must exit, without signaling ready.
- Force a different controller to exit when its child and a descendant
  are both alive. Both retained process handles must signal termination.
- Keep an unrelated canary alive in both cases and run a fresh independent
  normal job check afterward.

The observer starts only copies of this executable. It passes only a
write-end of an anonymous report pipe to the controller; it never inherits
or duplicates the job handle. The fixed report contains process IDs and
creation times. The observer uses them to acquire and check observation-only
handles while the processes are still alive. Termination acts only on the
retained handle for the observer's own controller, never on reported IDs.
See Microsoft's [explicit handle inheritance](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
and [process creation timestamps](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getprocesstimes).
Missing or inconsistent evidence fails the probe.

## Run on a Windows test host

Use an x64 Developer Command Prompt, from this fixture directory:

```bat
cl /nologo /std:c++17 /EHsc /W4 /WX /D_WIN32_WINNT=0x0A00 /DUNICODE /D_UNICODE job_probe.cpp /Fe:chloq-job-probe.exe
chloq-job-probe.exe
chloq-job-probe.exe --owner-death
```

On GitHub Actions, select this experiment branch in the existing **Windows
owned-process probe** workflow only after runner availability and dispatch
are authorized. The workflow compiles once and runs both modes within the
existing six-minute job limit. Each mode must exit zero and print its own
exact one-line JSON receipt; either mode failing, missing its receipt or
printing a different receipt fails the job. Successful receipts are printed
separately in the job log. The workflow publishes no artifacts.

Require zero exit for both commands. The second command's expected success
fields are `controller_death_before_resume`, `controller_death_running_tree`,
`retry`, and `unrelated_canary`, each `"passed"`. Treat timeout, missing
receipt, host restrictions and unavailable handles as failures, not proof
of cleanup. Record Windows build, compiler, commit, commands and exit status.

## What was actually verified

On Dec 8, 2026 IST, two strict x64 LLVM-MinGW cross-builds from Linux were
byte-identical; imports and PE32+ structure were inspected. Use the pinned
toolchain and build flags in [the first cross-build](CROSS_COMPILE.md).
This fixture source SHA-256 is
`7f4686aa02bb8c21064595ec9a676924136b0715ff05d534140907fbad8ca322`;
the locally built probe SHA-256 is
`4ede9699af9749f1802c549f3b60cef2812cd1eeb0b1d1454f83582157549d18`.
No binaries are in Git. The earlier queued native GitHub run is pinned to
an older commit and cannot validate this new mode.

Even a future pass would not test interruption **inside** CreateProcessW,
whole-request suspend/resume behavior, real model process safety, or CHLOQ
installation. The application executable and publication are still gated.
