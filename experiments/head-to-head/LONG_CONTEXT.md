# Context capacity: native input versus indexed library

**50,000 usable input tokens** is a native long-mode acceptance target, not the value of the runtime flag. Count the real template and reserve output first. The pinned SmolLM3 3B GGUF advertises 65,536 tokens; the pinned Qwen3 4B file advertises 40,960. [The SmolLM3 model card](https://huggingface.co/HuggingFaceTB/SmolLM3-3B) describes 64K training and 128K with extrapolation; that is not permission to extend a pinned production profile. [llama.cpp documents separate context and cache settings](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).

For the pinned SmolLM3 3B, 36 layers, four KV heads and 128 dimensions per head imply an unpadded f16 KV payload of 3.57 GiB at 50,000 input + 2,048 reserved tokens; a 65,536 allocation uses 4.5 GiB before model weights, runtime/OS overhead or prefill peaks. The 1,915,305,312-byte model adds about 1.78 GiB of weights on disk; disk size is not a measurement of peak RSS. A hypothetical million-token full cache is about 68.8 GiB before weights and is beyond this GGUF's advertised window anyway. `capacity.mjs` estimates the payload; it always reports native qualification as false. A 50K profile must have real measurements for admission and the interaction deadline, not only a larger number in the launcher.

There are at least two binding app limits: 4,096 in the launcher/runtime profile, and 16,384 UTF-8 bytes in the validated browser/backend conversation envelope. Lifting one does not lift the other. The 1,024-byte approved note reference is a third independent safety contract. Leave production unchanged until a long-context design accounts separately for bounded ingress, tokenizer-based admission, owned-runtime context, cache and thermal/RAM checks, and rate/timing limits. Keep the lightweight mode for constrained devices. Use deep-context labeling only if the exact runtime admits at least 50K user tokens plus reserve. Stress-test early, middle and late evidence, conflicting revisions, request cancellation, real peak memory, and conditional correctness inside the existing 45-second interactive deadline. If a longer task needs a separate declared mode and deadline, do not silently change the alpha gate.

## Verified index prototype, not native 1M context

The experimental in-memory SQLite lexical index retains the latest revision only, then returns whole matching chunks under a bounded JSON byte budget. It was verified on **1,025,035 input tokens** from the real pinned SmolLM3 tokenizer, not a whitespace estimate. The synthetic corpus had 1,024 current records, 5,735,466 bytes, SHA-256 `42448a7bd5f3e9c90d822239f51f82a2c55861651847008667134f5c6ce91773`. The test retrieved a near-end revision in 5,684 encoded bytes and excluded the superseded revision. Tokenizer executable SHA-256: `c635c75630b67f5759252ac75401bff23f9c057ba34dcfdf6994c5f8827c495f`. This is a local synthetic lookup, not semantic retrieval, question answering, storage of user notes, production routing, or a million tokens fed into a model.

Reproduce the exact active corpus (the generator's final extra row is the old revision and is intentionally skipped in this fixture):

```sh
node --test capacity.test.mjs index.test.mjs score.test.mjs
node index.mjs
node --input-type=module -e 'import {fixtureRecords} from "./index.mjs";const seen=new Set;for(const r of fixtureRecords())if(!seen.has(r.id)){seen.add(r.id);console.log(r.text)}' > synthetic-index-corpus.txt
llama-tokenize -m /path/to/pinned-smollm3.gguf -f synthetic-index-corpus.txt --show-count --no-bos
```

## Standalone baseline result, separate from the cold head-to-head

The direct SmolLM3 check loaded one 4,096-token process and then ran requests sequentially. It produced 8 outputs, hit one per-request diagnostic timeout, failed to return two other outputs after the model stopped responding, and did not run the final case. The owned child exited via SIGKILL; exact cause was not established. Exact format plus content: 0/12 on this incomplete run; revision cases 0/3, with real answer errors beyond formatting (including both excluded boundary cases). At least one response had correct content wrapped in Markdown, which is not accepted by the exact-JSON rubric. See `direct-diagnostic.jsonl` for all rows. This used a 15-second diagnostic per-call cap and an already loaded model; it does not establish CHLOQ runtime behavior, the 45-second cold gate, full-application egress, or a win over Hermes.
