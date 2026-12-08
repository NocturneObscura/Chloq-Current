# Windows elapsed-clock diagnostic candidate

This isolated candidate accepts exact 100 ns ticks from a future trusted native
clock provider, and fails closed on invalid, regressing, or unavailable samples.
It is not imported by the application or the Windows Job lease. The test uses
inert input sequences, not an actual Windows suspend/resume. Before wiring it
in, establish trusted synchronous ticks in the request guard and test real sleep,
expiry without a second process response, and Stop/owned cleanup after resume.

Run: `node --test experiments/windows-elapsed-clock/elapsedBudget-windows.test.mjs`.
