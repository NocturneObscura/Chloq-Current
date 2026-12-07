# Tool slice foundation — October 2, 2026

Lab-stage shared registry includes bounded exact decimal power sums and linear
unit conversion. Unknown tools, malformed operands, non-finite numbers and
dimension mismatches fail closed. Results distinguish execution status from
the deterministic calculation verdict and report precision and assumptions.
Caller-supplied factual inputs are not independently certified.

Latest full test suite: 73 Node tests passed plus existing contract checks.
Mirrored into the version snapshot. An opt-in /api/execute-graph HTTP endpoint
is now available only with CHLOQ_ARCHITECTURE_V2=1; default legacy routing is
unchanged. Fresh hardware admission and the existing RAM ledger apply.
Live private-mode synthetic HTTP checks converted 250 cm to 2.5 m (460 ms)
and refused cm-to-seconds (362 ms), with no external access. Those live checks
were run earlier; the test-owned app was stopped after the checks.
Declared deadlines/resource estimates are metadata, not proven sandbox limits.
These bounded synchronous operations must not be generalized to subprocess
tools until isolation, cancellation and enforced limits are demonstrated.
Classical kinetic energy is separately gated by CHLOQ_PHYSICS_TOOLS=1.
Frozen quote integrity, freshness and metadata checks are implemented, not live
retrieval or independently audited extraction. Missing prices never become zero.
Quote arithmetic rejects mixed currencies and mismatched timestamps.
Only anchored unit-conversion, power-equation and kinetic-energy requests currently reach the
structured tools through normal/private execution; broader graph planning and
specialist routing are not implemented. Upstream assumptions and limitations
remain visible in assembled supported results.
Adaptive admission currently applies only to the tool slice, not legacy LLMs.
Production numerical workers, safe live retrieval and model-quality comparison
remain unfinished. No dedicated numerical environment or extra models added.

Live synthetic equation check at 2026-10-02 02:05 UTC: the actual local app,
architecture flag enabled, evaluated x=0.1 and y=0.2; x^2+y^2=z through
local:structured-tool. Normal mode returned 0.05 in 458 ms; private mode returned
0.05 in 366 ms. Both were HTTP 200/completed with web_augmented=false, no LLM
or cloud fallback. The test-owned app was stopped afterward. Private output
initially omitted the precision label; a regression-tested formatting repair now
includes it. These timings precede that label-only repair.

Live physics and dimensional-rejection repeat at 2026-10-02 02:52 UTC, both
architecture and physics flags enabled, actual local app without mocks:

| Input | Mode | Result | Duration ms |
| --- | --- | --- | --- |
| mass=2 kg, velocity=3 m/s | normal | completed: 9 J | 456 |
| convert 2 kg to s | normal | unavailable | 362 |
| mass=2 kg, velocity=3 m/s | private | completed: 9 J | 362 |
| convert 2 kg to s | private | unavailable | 359 |

All four were HTTP 200 with web_augmented=false. Successful results named
local:structured-tool and stated IEEE754_double precision and classical-only
limitations. No cloud fallback or model inference occurred. The test-owned app
was stopped. Unsupported dimensions were refused, not approximated.
