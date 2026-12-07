# CHLOQ correction and private alpha review

2026-11-28. Working source is `deployable-local-beta` at `dd863cf` with
uncommitted changes in the canonical checkout. This review is for one person
running CHLOQ on their own device. Linux cloud diagnostics and the intended
Ryzen 5 7520U, 8 GB, Windows 11 laptop have separate acceptance evidence.

**Decision. Keep the private alpha release on hold.** CHLOQ now preserves the
original request through a model split and verifies which outputs advance
through its dependency chain. The latest real model screen still admitted zero
profiles to confirmation. Model quality and target safety remain release gates.

## What I had wrong

The original goal was to use more of the owner's hardware, spend fewer cloud
tokens, reduce data centre dependence and widen access to stronger AI. The ASUS
laptop provides a test target. CHLOQ is supposed to work on a wider range of
machines. The owner asked to combine Algorithms A and B into one system. A/B
comparisons are still useful for research.

The original division of work put local/cloud allocation in the mathematical
algorithm. The small model was to decompose work and rank computational weight
and logical order. A scheduler combines those signals with actual prerequisites.
A share of work assigned locally and physical CPU/RAM use are separate
measurements. Task demand, available resources and model capability also need
separate evidence. A numerical scale or tensor does not supply calibration.

The Qwen3-1.7B-Base LoRA scorer was real project work. The supplied files include
120 generated rows, 49 curated rows and Windows checkpoint metadata at step
4 of 12. The separate Linux account describes a 102/18 split and 21 scheduled
steps. The matching adapter weights, final evaluation and deployed scorer remain
unrecovered. Laya's historical fitted experiment is separate, and its current
sidecar is advisory. DistilBERT came from a Gemini false trail, as the owner
corrected. The original record and local Codex transcripts are covered in the
[external recovery ledger](/workspace/transfers/chloq-transcript-reread-20261126/SOURCE_COVERAGE.md).
See also the [training reconciliation](../ROUTING_TRAINING_RECONCILIATION_2026_11_23.md).

Plan C includes a durable core and subject vault for external and conversational
knowledge, rolling working context and end-of-session curation, worked examples,
vision and a hard local-only private area. Approved notes and source inspection
cover part of that intent. Detachable specialists, Teacher Freedom, and the six
named research proposals remain in the roadmap while Phase 1 is qualified.

## Decisions and defects

The original seven groups identify policies visible in source. Their authorship
and reason for adoption cannot all be recovered from Git.

| Policy or gap | Current disposition |
| --- | --- |
| 1. Fixed 3B helpers | Retain as the current baseline. Compare the same requests using intact inference, a simple one-pass plan and the full planner/validator. Count helper calls and check lost constraints and bad dependencies. |
| 2. Scalar model-reported complexity | Treat the 0–100 value as an estimate. Recover the original LoRA payload if it becomes available. Evaluate per-model feasibility and quality against measured time/RAM and a cheap rule baseline before adopting a replacement. |
| 3. Confidence as rewrite authority | Fixed at the final task boundary. The original request is enforced by code. Confidence still screens supporting plans. Low confidence or planning failure can still lead to the existing intact fallback when cloud is allowed, and Local Only may refuse. That policy needs a separate quality/availability comparison. |
| 4. Task type and model size tiers | Retain until matched outcomes establish relative capability and cost on each qualified device tier. Keep the exact reviewed model, quantization, runtime and task limits in every result. |
| 5. Thinking disabled by default | Retain pending fresh results. In the prior screen Smol thinking off and on both had 6/24 whole answers. The on arm finished 21/24 and took about 29% longer at the median. An exact-format defect affected some answers and the corpus also contains real reasoning errors. |
| 6. Relative device headroom | Retain measured physical RAM and thermal vetoes. Before routing from a universal score, compare measured time, memory and thermal behavior against the current reactive policy. Live HTTP planning still accepts caller-provided metrics. Review their effect on route choice separately from native admission, which samples again. |
| 7. Concatenation as final answer | Fixed for live model splits. The issued final task answers the original request after receiving all supporting results. If it fails, successful work is shown as incomplete. A reused terminal formatter avoids another call when possible. |
| 8. Intermediate result provenance | Added and repaired for the live model split. The server checks issued dependencies and exact role history before dispatch. Only keyed digests and lengths are kept in the interaction. Legacy standalone, simulation and tool contracts remain outside this change. |
| 9. Live evidence can be omitted by a planner | Added. The final composer consumes supplied evidence. It cannot certify freshness if supporting tasks missed a retrieval requirement. Reproduce that gap on a frozen current-information fixture, then compare an explicit acquisition requirement with draft claim checking. Preserve no-web and consent boundaries. |

## What the checks establish

Before the repair, a 0.99 validator score allowed the worker description to
drop the original units and format. The next regression reproduced an early
final call returning HTTP 200 before its prerequisites had run. A third check
reproduced the same gap in a dependent intermediate call.

The repaired path binds the final task and dependency order when the plan is
issued. Missing outputs or altered history/context refuse before dispatch and
leave a valid request eligible. The HTTP fixture verifies a local-to-cloud
handoff followed by final composition. It includes Unicode and a paragraph
separator inside an output, verifies the exact original prompt in role history
and observes no search. These transports use fixtures.

Full software checks finished with 1,242 canonical and 1,215 mirror Node
tests passing, zero failures or skips, and passing top-level contract scripts
and documentation checks in both checkouts. The first canonical run failed
nine tests because fixtures assumed the old task count, rewritten description
or empty first-turn history. The updated fixtures retain their negative
assertions and use the issued plan and history for the successful retry.
The first run and the corrected final run are both retained in
[the verification logs](/workspace/transfers/chloq-alpha-correction-20261128).

Before this fix, the repaired November 23 cloud campaign measured 2/4
adequate on direct inference and 1/4 on full routing on its small confirmation
set. Median wall time was 2.160 seconds direct and 20.337 seconds routed in
that comparison. Treat these results as a reason to test the new composition
cost on fresh cases. [November 23 evidence](CLOUD_NATIVE_ALPHA_2026_11_23.md)

Before the owner paused Gemini testing, a separate live Direct Cloud smoke
returned the requested exact token with no web retrieval. The direct Node
connection had returned `ECONNREFUSED`. With the workspace proxy enabled
through `NODE_USE_ENV_PROXY=1`, the configured `gemini-flash-lite-latest`
alias completed with reported provider identity `gemini-3.5-flash-lite`.
The smoke used synthetic content. It covers connectivity and one instruction,
with real local and Gemini inference together still to be tested.

## Path to an installable private alpha

1. **Verify the repaired source.** Run canonical and mirror software gates.
   Preserve the first failing receipts. Close any regressions in consent,
   cancellation, context lifetime and restart. Reproduce the missing live
   evidence case and review caller-supplied telemetry before qualifying routing.
2. **Qualify whole answers on fresh cases.** Compare one justified stronger
   local candidate with intact Smol thinking off. Freeze tasks, seeds, model
   settings, semantic rubric, format rubric and per-family minimums before
   running. Use the existing fresh confirmation protocol. Keep all failures.
   If zero profiles qualify again, keep the candidate internal.
3. **Measure CHLOQ's contribution.** With the same worker configuration and
   budget, compare direct same-model inference, a simple hardware-safe policy,
   and CHLOQ's full plan. Include mixed requests, ambiguity, permission refusal,
   current information and failed predecessors. Measure whole answer quality,
   cloud requests/tokens, wall time, peak memory, cancellation and native calls.
   If full planning adds cost without a meaningful benefit, keep it off by
   default for that task class. Then resume the real hybrid provider trial when
   authorized.
4. **Qualify the runtime on the supported machines.** Run constrained Linux
   trials first. Separately exercise the actual target with genuine temperature
   and memory readings, cold/warm starts, external load, cancellation, crash
   cleanup and recovery. Preserve 900 MiB physical headroom, the 85°C ceiling
   and the single capacity ledger. Windows needs its own supported installer,
   ownership/exit and sensor evidence.
5. **Produce and test a private candidate.** Pin code and assets, verify a
   clean install, run a real useful session and exercise interruption, restart,
   backup and restoration from a prior generation. Review open note recovery
   cases in [the acceptance checklist](../PRIVATE_ALPHA.md). Have an independent
   reviewer check the dated evidence and issue separate platform decisions
   before any publication.
