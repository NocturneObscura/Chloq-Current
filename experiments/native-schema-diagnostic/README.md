# Saved-note output shape diagnostic (private, not for distribution)

Question: does the previous strict-threshold error come from output formatting or from applying the rule? The same standalone SmolLM3 3B process saw the same request in both arms. All model/runner pins, thread/CPU/memory limits and per-request deadlines come from the previous isolated diagnostic. Arm A requested generic JSON; arm B added only a strict [llama.cpp answer-shape schema](https://raw.githubusercontent.com/ggml-org/llama.cpp/b11200/tools/server/README.md) containing types, keys, and the already stated status enum. No schema contained the expected answer, observed values, candidate identifiers, note text or test labels. The two original fixture subsets, reused for diagnosis rather than held out, ran in fresh loopback-only Linux namespaces, each with three alternating warm pairs. This is not a CHLOQ invocation, production thermal validation, laptop benchmark, or new acceptance criterion.

- Generic JSON: **1/6 exact**, including one timeout and two wrong-shaped ID lists.
- Schema-constrained: **2/6 exact**; all six responses had the requested shape. The inclusive lab task improved; the original 12 kg task still returned Swift instead of Kestrel under both formats. The revised stock case still applied the wrong bounds in both arms. The constrained returns case also lost the standing exclusion.
- Both isolated process groups exited normally and were confirmed absent. Paired rows include actual warm request times; no cold or app performance was measured.
- No production change. Do not merge output-schema enforcement as a reasoning fix. Keep structured exact rules separate from ordinary prose. A future candidate must improve decisions about active rules and boundaries on genuinely unseen examples, then pass the unchanged real-app native gate.

Reproduce on the documented isolated managed VM with the same trusted public runtime and model archive as the [prior standalone diagnostic](../native-no-thermal/README.md). No model or runtime is included.

```sh
bash experiments/native-schema-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf A
bash experiments/native-schema-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf B
```

Raw synthetic result rows and isolation evidence are saved in `result-a.jsonl` and `result-b.jsonl`. Local asset-path strings from the digest check were omitted. Run both groups sequentially; limits remain unchanged.
