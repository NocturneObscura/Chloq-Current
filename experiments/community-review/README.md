# CHLOQ Community — free-release review packet
**Private for owner approval. Not released or licensed; no runnable public alpha authorized.** Free of charge is a price choice, not permission to reuse source. Keep the development repository and its history private.

## Candidate and supported scope
- Current [owner-only Linux software preview](https://github.com/NocturneObscura/Chloq-Current/actions/runs/48055808134/artifacts/16164782590), source `b8280798a811ac9e77440c7803a8c113903acef0` on `experiment/alpha-defensive-fixes-dec8`.
- Linux + Node 18.19 or later, browser on localhost; observed on clean Ubuntu runner using Node 24. No EXE, public server, model or runtime bundled. Neither Windows nor macOS is a qualified distribution target. Browser/loopback/software verification is not model acceptance.
- Both authorized VMs lack CPU telemetry readable by the candidate. Genuine cold/warm correctness, owned model cancellation, resource behavior and same-model baselines on supported devices are still gated. The [old standalone held-out result](https://github.com/NocturneObscura/Chloq-Current/blob/638d017bde95057f21ba807236452ddd68bf8b8f/experiments/head-to-head/INDEXED_HELDOUT.md) was 3/4 (failed a strict boundary), not a product speed/accuracy win.

## Five-minute software preview
1. Download the private artifact as the owner. Verify the outer ZIP SHA-256 `876a89352cfabe87baae2590064e9bcd6bb870ec90529c6cdf8d587b71b7f808` and inner tar SHA-256 `9a733dd1e21beae7c9f63fb320f2aafd56e8e24a70655d998248710ae020bd33` against this separate recipe.
2. Extract the inner archive into a **new private directory**, preserving modes, and follow the included README:
   ```sh
   node scripts/verify_local_release.mjs --directory "$PWD" --expected-manifest-sha256 4c813bc8e873aafcac5469c2cce5117e7e478fb358a2a9bc97abb5dd16fc9762
   npm start
   ```
3. Open the printed localhost URL and leave Local Only selected. The built-in greeting is software smoke, not AI. For model tests see the [verified one-command physical Linux kit](https://github.com/NocturneObscura/Chloq-Current/blob/8fd5bc730a79460610ac9e2b6f7b1210c797a7cb/experiments/physical-validation/README.md); don't add a cloud key to work around a local gate.
4. There is no auto-updater. A verified new package goes into a new directory after clean shutdown, with project data kept separately. Back up user data privately and verify restore before any schema change. Same-version reinstall/rollback was tested; downgrading real data across versions was not. If release authenticity needs to go beyond HTTPS plus independent checksums, require a real, separately managed signing key; don't invent a signature.

## What can go to testers
The internal package is **not** the public distribution bundle: recipients can read the backend JavaScript, not just the UI. Keep private tier routing internals, trained adapters, sensitive setup, research datasets, benchmarks/oracles, operational traces and repo history out of any share. A different license, obfuscation, or a password inside a public ZIP does not protect material you deliver to the public.

After actual alpha acceptance, choose one exact delivery surface and get owner approval before sharing: (a) a free pilot build, with a separate review of what executable and source it actually exposes and what testers may do; or (b) a transparently labelled static demo/SDK with reviewed generic code and synthetic data, **not** a runnable alpha. Don't promise that removing all proprietary core from this bundle still leaves a runnable CHLOQ. Keep essential privacy controls in Community. No payment infrastructure is needed. No new license yet. No repo access just to download a package.

The independently verified private artifact contains 113 allowlisted files, no packaged credential files, weights, runtime or history; bounded known credential signatures had no hits. This is not a comprehensive disclosure/right-to-distribute audit. In the reviewed candidate range only (38de1486 → b8280798), 12 paths changed and four ship; tests, CI workflow, trace/evidence and repository history stay outside the archive. Older history and other refs were not cleared. The archive still contains readable routing, complexity policy, admission/config, graph executor, runtime-gating and packaging mechanisms; keep it owner-only until those boundaries are intentionally approved. Node and optional runtime/model assets are external: record separate upstream rights, pinned transformations and notices before deciding whether to distribute them. Keep a fresh history-free delivery surface; do not make the private working repository public. Check exact derivatives, names, blobs, dependencies and rendered docs before release. Existing owner statement about original AI-generated inputs is provenance context, not independent rights validation.

## Why choose CHLOQ: hypothesis, not claim
If proven, CHLOQ could make one ordinary machine answer using the latest approved project note and an earlier rule, decline when necessary, stay verifiably within the user's Local Only boundary, and choose a viable model without the user doing the setup math. Generic local chat, routing, project knowledge, fallback and cheap model access already exist.

- [NVIDIA PAIR](https://docs.nvidia.com/local-ai/nvpair): routes among available LAN systems and supported engines. Multi-node throughput is not a fair single-host speed claim.
- [LocalRouter](https://localrouter.ai/docs/model-selection-routing/): local API gateway with model rules, classifier/fallback and free-tier strategies; also has [opt-in conversation memory](https://localrouter.ai/docs/memory/). Closest routing comparison.
- [Msty](https://docs.msty.ai/nexus/smart-routes): smart routing, plus documented hardware-guided onboarding and protection features. Closest desktop routing UX competitor.
- [Jan](https://docs.jan.ai/desktop/quickstart): offline local inference plus cloud connections and [Projects](https://docs.jan.ai/desktop/projects). Strong existing local/project baseline.
- [Ollama](https://docs.ollama.com/faq): already supports local-only configuration and memory-aware serving. Credible minimal baseline.
- [OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection): hosted routing and fallback with configurable provider/data options. [Data terms](https://openrouter.ai/privacy/) distinguish provider processing from staying on-device. Relevant cloud cost case, not a local privacy equivalent.

## Tests to prove or kill the claim
1. On an eligible physical host, compare normal CHLOQ against direct same-GGUF/llama.cpp with matched template, admitted facts, context, threads, sampling and genuinely cold state. Grade exact outputs and guard refusals across revisions/deadlines. Include wall-clock time from Send, peak resident memory, cancellations, cleanup, misses, and independent scoped network observations. Separate context-selection usability from reasoning quality by giving both arms the same allowed evidence for the causal test.
2. On synthetic, expressly shareable fixtures compare end-to-end setup/revision/cancel/reopen to Jan or LocalRouter in a disclosed local configuration; compare model/routing economics against an authorized cloud route only at matched quality. Report cost per correct completed case (provider charges and measured local power if observed), not zero API fees presented as zero cost.
3. No competitive win until paired results exist. Record OS/runtime, matched parameters, model hashes, case denominator, warm/cold separation, and every timeout/refusal. Never count a simulated reading, source-app test, or mismatched product as a win.

## Pilot without telemetry or vanity metrics
Start with 10 invited testers from the intended audiences once the gates pass; expand toward 100 genuine testers, then 1,000 monthly active users as **targets**, not forecasts. Use manual opt-in check-ins: first successful launch, first useful task, whether they return within seven days, and which problem they would pay to have solved. No automated feedback traffic, log uploads, usage tracking, payment or artificial feature restrictions. [Feedback and bug-report template](FEEDBACK.md). A separate Community discussion/issue surface can follow owner approval, without publishing the development repository or its private history.
