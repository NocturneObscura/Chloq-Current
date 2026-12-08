# Experimental Node-to-Windows job lifecycle bridge

This intentionally launches **only inert copies of the native fixture**.
It does not enable CHLOQ model launch, accept arbitrary commands, bind a
network socket, or change production inference, hardware or privacy policy.

The outer Node harness retains a separate observation pipe. A short-lived
Node controller starts the Win32 helper with a private stdin lifetime pipe.
Only that controller owns the writer. The helper strongly owns its job,
checks membership before resume, and retains exact process handles. It
cleans up when it receives explicit Stop or when abrupt Node death closes
the lifetime pipe. A clean receipt requires the original process handles
to signal exit, zero active processes in the retained job and survival of
an unrelated canary. The owned canary is then reaped by handle.

The Windows CLI exercises explicit Stop, loss of Node before initial
resume, loss of Node with a running child and descendant, and a fresh
successful run. It stops the sequence if evidence is missing, duplicated,
malformed, truncated, or inconsistent with the current operation. All
timeouts are bounded fixture waits, not suspend-inclusive app budgets.
The harness does not expose a PID-based termination path or treat helper
exit as evidence of cleanup.

Run the read-only Windows owned-process workflow on the exact experiment
ref. Linux supports only the receipt-parser tests and cross-compilation.
Neither proves native ownership. The Windows job verifies this handshake,
not the app's runtime adapter, Windows authorization, arbitrary native
startup interruption, thermal telemetry, local model output, or app EXE.
