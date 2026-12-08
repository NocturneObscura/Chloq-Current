# Experimental Windows lease clock integration

The existing inert Job lease adapter (base 97405acb) now has an opt-in
require-native-clock path. An unavailable, regressing, or expired trusted
synchronous clock prevents launch grants and new readiness claims. It closes
the original helper input and does not release a held reservation without
adequate evidence. Evidence already observed stays available for diagnosis but
is not itself a release authorization after clock failure.

Run `node --test experiments/windows-lease-clock/windows-lease-clock.test.mjs`.
Six tests used inert streams and synthetic ticks. The sibling elapsed budget
module is copied for this isolated diagnostic only. Neither enables actual
Windows inference, and no test sent a real worker, performed suspend/resume, or
used authentic Windows interrupt time. The next prerequisite is a trusted
native synchronous clock provider and actual suspend/Stop verification.
