# Buying a context window is not the same as filling it

This bounded standalone experiment used the same pinned SmolLM3 3B GGUF and b11200 CPU runtime with two threads, q4_0 K/V, Flash Attention, batch 128, ubatch 64, one fresh child per case, and a 45-second wall deadline including startup. All inputs were generated fixtures. The native CHLOQ app and its production thermal/cgroup/resource gates were not exercised.

| Runtime window | Actual prompt | End-to-end | Prefill | Sampled peak child RSS | Output |
| --- | ---: | ---: | ---: | ---: | --- |
| 4,096 | 605 | 27.677 s | 22.114 s | 3,339,256 KiB | Exact |
| 52,224 | 605 | 28.514 s | 21.504 s | 4,315,852 KiB | Exact |
| 52,224 | 2,141 | 42.633 s to transport failure | Not available | 4,315,096 KiB | No answer; child SIGKILL |

This single pair measured roughly the same short-request latency with about 0.93 GiB more child RSS for the large preallocated window. The short prompt was processed at around 27–28 prompt tokens per second; that is not a safe prediction of throughput for much longer prompts. The earlier true 50,243-token diagnostic left about 38 seconds after startup and tokenization; it would need more than 1,300 prompt tokens/sec even before generating an answer. This separates the memory cost of the window from the compute cost of processing an actual long prompt. It does not establish that the runtime can sustain either on other hardware.

The 2,141-token case had essentially the same peak child RSS as the 605-token request in that window, but returned no output before child exit. The reason for SIGKILL is unknown. Treat this as a failed observation, not an extrapolated benchmark score, proof of an OOM, or proof that the deadline fired.

## Indexed answering as a separate path

`indexed-answer-probe.mjs` runs only after the cost probes have stopped. It rebuilds the exact 1,024 synthetic records from the earlier 1,025,035-token case and finds the one current revision. The fixture's approved evidence span is its first sentence, not an automatic policy to shorten an approved note. The probe records the exact source ID, revision, hash and evidence span, excludes the old revision, and gives the model just that approved passage. The fact is checked after generation, not injected as an answer. This is a single lexical-match task, not evidence of semantic retrieval, arbitrary million-token question answering, or integration with the browser.

Results: the plain-text run did not meet the exact-word rubric (the raw plain output was not captured, so the failure is not classifiable). The follow-up kept the same evidence, instructed the model to return a single named JSON field, and used the runtime's JSON-object format, which does not constrain the value to the correct answer. This pass returned `{"cabinet": "Vela"}`, exact, in **9.515 seconds including startup**, with **107 prompt tokens**, and the owned model process exited normally. The index selected the evidence in 66 ms. This one measured result supports testing an indexed low-memory path against more cases; it does not promote it or prove generalized reliability.
