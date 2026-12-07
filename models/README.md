# CHLOQ local model tiers

The [model registry](../backend/models.json) pins model IDs, files and SHA-256
checksums. This repository ships source, not model weights. Download only the
profile you intend to test, after reviewing the model terms. The default Bash
download profile is `base`, not a recommendation for every device.

| Tier | Model | Quantization | Download profile |
| --- | --- | --- | --- |
| 1B | Llama-3.2-1B-Instruct | Q4_K_M | `micro` |
| 3B | SmolLM3-3B | Q4_K_M | `base` |
| 4B | Qwen3-4B | Q4_K_M | `middle` |
| 7B | Qwen2.5-7B-Instruct (two shards) | Q4_K_M | `base` |
| 8B | Ministral-3-8B-Reasoning-2512 | Q4_K_M | `middle` |
| 9B | Gemma-2-9B-it | IQ3_M | `base` |

The Linux download script accepts `micro`, `base`, `middle` or `all`. It
resumes partial files with a `.part` suffix and checks the pinned checksum
before promoting a download. For example, `npm run models:download -- micro`
fetches the 1B model only. To verify that installed tier, run
`node scripts/verify_models.mjs --tier 1B`. Use an absolute
`CHLOQ_MODEL_DIR` to keep downloaded files outside the checkout.

This list does not establish that a tier fits a device, can run under current
load, or provides acceptable speed and answer quality. Those are separate
checks. CHLOQ manages one resident local model at a time. Read
[Local Preview](../docs/LOCAL_PREVIEW.md) for the native-runtime requirements
and the platform limits before trying to load one.
