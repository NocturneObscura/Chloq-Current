# CHLOQ local model tiers

These models are downloaded as resumable GGUF files by
`scripts/download_models.sh`. They must be loaded sequentially on the target
7 GiB laptop; CHLOQ must never assume all tiers can remain resident together.

| Tier | Model | Quantization | Intended role |
| --- | --- | --- | --- |
| 3B | SmolLM3-3B | Q4_K_M | decomposition, summarization, ordinary chat |
| 7B | Qwen2.5-7B-Instruct | Q4_K_M | coding and medium reasoning |
| 9B | Gemma-2-9B-it | IQ3_M | difficult local escalation only |

The 9B quantization is deliberately more aggressive. On this machine, quality
must be evaluated against latency, swapping, and OS responsiveness before it is
allowed in automatic routing.

Partial downloads end in `.part`. Re-running the script resumes them.

Once a tier is ready, start its local OpenAI-compatible llama.cpp server with
one of:

```bash
npm run model:serve:3b
npm run model:serve:7b
npm run model:serve:9b
```

Starting a different tier stops only the prior CHLOQ-owned llama server. It
does not kill unrelated model processes.
