# Saved-note reference-model diagnostics

**Private experiment, not a CHLOQ native verification or a release gate.**
These runs used an independently started, offline, loopback-only Linux
`llama-server` with synthetic note text. They did not use the app's memory
store, planner, router, hardware admission, or native process supervisor.
The model saw the note, prior user turns, and a synthetic final request; it
did not receive the answer key. The direct arm tested exact visible output,
so a correct explanation with the wrong output format did not count.

## Reproducible inputs

Runtime: official [llama.cpp b11200 Ubuntu x64 release](https://github.com/ggml-org/llama.cpp/releases/tag/b11200).
Archive SHA-256 `d6fbb47c57ce3495ca246b21010e1c46223f3f501b8465cd0b47139888b9f1fe`;
`llama-server` SHA-256 `9a4e9182ba95d6c01518f0b168f24e416c858de49dfabbfdd733bfbe07387da8`.
SmolLM3 3B Q4_K_M downloaded from the
[pinned GGUF snapshot](https://huggingface.co/ggml-org/SmolLM3-3B-GGUF/tree/4965cb60b150737b68a0408c36aeefb65078f894)
and matched CHLOQ's model SHA-256
`8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e`.
No model files, runtime binaries, server logs or user records are included here.

Keep runtime and GGUF files on a disposable Linux test host, not in this
repository. For the first trial, reproduce the relative paths used by the
script in `calibration/`; for the fresh runs place the runtime and model
files one level above the respective run directory. Verify all checksums
before execution. Both arms in each run use the same model, seed, sampling,
CPU limit and input note. Arm order alternates between cases. Timing is
standalone local request latency, not a cold-routing measurement.

## Observations

- **3B, calibration:** the direct names-only arm and the named-decision arm
  each returned 2 exact answers in 7 attempted cases. The named-decision arm
  got the original strict Indigo case right, but often added weights to names
  and was refused by the exact format check. The process ended by SIGKILL
  before all cases completed; the incomplete cohort earns no promotion.
- **3B, five newly written cases:** 0/5 exact for the direct arm and 0/5
  for ordered Boolean decisions. The model repeatedly included an excluded
  endpoint, missed an exception, or produced the wrong output shape. The
  named and ordered approaches were thus not promoted. The owned process
  exited cleanly at the end of the fresh run.
- **4B:** Qwen3-4B Q4_K_M from
  [the pinned GGUF snapshot](https://huggingface.co/ggml-org/Qwen3-4B-GGUF/tree/2f3b082b1356a6123f7ed71e65aea340da25d53c)
  matched the expected model SHA-256
  `ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328`.
  At a 2,048 token context it failed to allocate its KV cache inside the
  fixed memory limit and made no requests. At a 1,024 token context and
  smaller batches, within the same memory cap, the model ran all five
  fresh fixtures. Exact output: **0/5 direct, 3/5 ordered decisions**.
  The valid-looking decision vectors still failed the half-open boundary
  and the imported-note instruction case. The latter selected the name
  written in the untrusted footer, directly contrary to the earlier rule.
  No arm is safe to promote. This is also not a like-for-like speed test
  between 3B and 4B: the 4B model needed a smaller context and batches.
  The owned 4B process exited cleanly after the complete run.

Next: use deterministic evaluation only for independently typed and
explicitly approved fields. Leave the ordinary prose path unqualified.
Measure the cold-planning fix through CHLOQ on a host that passes its
unchanged native admission and ownership checks. Nothing here authorizes
cloud egress, bypassing memory or thermal guards, changing model defaults,
or distributing a Windows executable.
