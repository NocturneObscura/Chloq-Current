# Experimental Node-to-Windows job lifecycle bridge

This intentionally launches **only inert copies of the native fixture**.
It does not enable CHLOQ model launch, accept arbitrary commands, bind a
network socket, or change production inference, hardware or privacy policy.

The outer Node harness owns a separate private per-trial receipt file. A short-lived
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

The first native run `47986620602` passed explicit Stop but timed out on
the first abrupt Node death case, so did not prove the remaining cases.
The observation channel now uses a unique receipt file instead of waiting
on the controller's stdout-pipe close. The helper's lifetime pipe, real
Node termination and strict cleanup assertions are unchanged. A native
rerun must still prove all four cases; silence is not cleanup.

For this diagnostic, only the helper is spawned detached, so libuv's
[default Windows kill-on-close job](https://raw.githubusercontent.com/libuv/libuv/v1.x/src/win/process.c)
does not kill it along with the Node controller. The C++ helper's own
job remains kill-on-close and the explicit lifetime/EOF channel remains
required. This tests a narrow fixture relationship, not an endorsement
of detached production model processes.
