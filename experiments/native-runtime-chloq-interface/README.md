# Native engine interface and fixed-rule diagnostics

Lab runs only. No product code or runtime registry changed. The [preceding runtime evidence](../native-runtime-b13070/README.md) identifies the reviewed archive, executable, full bundle, SmolLM3 3B model, and isolation. Executable and model SHA-256 matched before the series. No production CHLOQ process, physical temperature, app Stop, or physical package qualification was involved.

## Actual engine with CHLOQ's client helpers

The standalone b13070 server used the default integrated Linux launcher arguments (six requested threads, context 4096, batch 2048, ubatch 512, f16 caches, port 8080). The separate network namespace had loopback only, CPU affinity stayed at two vCPUs, and the existing resource and parent-death controls stayed on. Identical blobs from integrated source 6c15af8a6c3f1c4b5a1f4ff4e644408beb0caedb were used for the context probe, bounded response reads and completion parsing. The non-streaming request used the registered model ID and SmolLM3's no-thinking setting.

- Runtime ready in 4,989 ms. Without the synthetic key model inventory returned 401.
- The actual CHLOQ helper read capacity 4,096, marked the 75-token prompt as fitting, and marked the 8,668-token prompt as not fitting. No oversized generation was sent.
- An auxiliary streamed request produced content in 2,711 ms; the HTTP client aborted before completion. A follow-up non-streaming request using CHLOQ fields and actual response helpers returned exact OK in 1,375 ms. This checks client disconnect and follow-up, not the app's Stop button or exact server-side cancellation timing.
- The isolated worker exited normally and its process group was absent. [Raw output](profile.jsonl).

## Strict bounds, revisions, exclusions and conflicts

Four fixed synthetic cases used the same runtime limits, 45 seconds per request and a 48-token output cap. Only the last sentence of the final user message changed in the control. These are lab diagnostics, not the sealed app acceptance set.

| Case | Expected | Explicit conflict cue | Neutral answer instruction |
| --- | --- | --- | --- |
| Strict ends | Breeze | False conflict | Selected Breeze, extra text |
| Revised rule | Pear | False conflict | Selected Pear, extra text |
| Retained exclusion | Mesa | False conflict; token cap | Selected Mesa, extra text |
| Equal-authority conflict | CONFLICT | Recognized conflict, extra text | Incorrectly selected Pine |

Strict score stayed **0/4** for both variants. The cue triggered false conflicts; removing it traded those false positives for a missed real conflict. Neither wording is a fix and no scoring criteria changed. [Cue output](rules.jsonl) · [Neutral output](rules-control.jsonl).

## Replay in a disposable private checkout

Use the verified model/archive and isolation command from [the preceding runtime evidence](../native-runtime-b13070/README.md) with the wrapper at this path. For either reasoning variant, copy this directory to a new sibling under the test checkout's experiments directory, then copy the chosen rules.mjs or rules-control.mjs over that copy's native.mjs. Use a 110-second outer timeout for interface or 160 seconds for reasoning. Run one namespace at a time and never substitute a non-isolated run. No archive, weights, key or real customer data was committed. The [exact private physical kit](https://github.com/NocturneObscura/Chloq-Current/blob/da834e903be215bbc75cf297df7294514ce28e8e/experiments/alpha-integrated-repairs/README.md) stays unchanged.
