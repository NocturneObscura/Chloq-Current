# Native policy compilation diagnostic (private, not a release)

A separate CPU-only llama.cpp sandbox compares a direct answer with a model proposing a short typed rule. The experimental adapter consumes the proposal and calls the exact existing quantity evaluator (`backend/typedQuantityExperiment.js`, Git blob `fb9470b5f40f4efb373f85addd8736c5dd487ba2`). In the direct arm, the model sees policy prose and record rows in a stable tuple format. In the compiled arm, it sees only the identical policy prose and an output contract; the code receives the exact typed rows independently. This compare changes both the division of labor and model evidence exposure, not only formatting. It does not test extracting rows from prose or infer that any model-produced policy is approved. No user input, project notes, app process, runtime registration, or thermal reading is used.

The compiler is deliberately narrow: integer quantities, up to one explicit lower and upper bound, one exact exclusion tag, or explicit conflict. It refuses malformed proposals rather than guessing. A valid-looking rule can still be wrong or omit an exception; the adapter is only part of a synthetic trial, not a safe production parser. Five focused software tests cover strict and inclusive endpoints, exact exclusion tags, one-sided rules, explicit conflict, and malformed input. Do not use this to silently turn user prose into authority.

The four frozen fixtures are a strict interval, a partial revision retaining exclusions with a later unapproved draft, negative ordered values, and equal-authority conflict. Score includes both correct selections and expected conflict with no selection. A timeout counts against the intended denominator. Arms run in alternating order within each fresh, warm two-case batch, with all runtime and resource pins inherited from the [prior isolated diagnostic](https://github.com/NocturneObscura/Chloq-Current/blob/11b763481f674c94e90304d099d80dc35f9946eb/experiments/native-no-thermal/README.md). Do not treat these small synthetic results as the full acceptance set, physical-device performance, or CHLOQ-vs-baseline certification.

```sh
node --test experiments/native-policy-diagnostic/compile.test.mjs
bash experiments/native-policy-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf A
bash experiments/native-policy-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf B
```

## Observed outcome

The direct arm was exact on **3/4** and the model-proposal-plus-code arm on **1/4** in the original 16-second-per-request diagnostic. Both passed the simple strict interval. Both timed out on the revision case. Direct was exact on signed bounds and on the conflict; the compiled arm proposed malformed operators and values for the negative case (rejected by code) and timed out on the conflict. Both isolated owned groups exited normally and were confirmed absent. `result-A.jsonl` and `result-B.jsonl` retain synthetic responses, statuses and timings; only the private asset paths from the digest output are omitted.

**Do not integrate this draft compiler.** The exact evaluator worked, but moving comparisons into code did not make the model reliably identify the rule. Do not silently repair rejected proposals, promote a model's valid-looking rule to approval, or infer that arbitrary prose is now supported. Explicitly authored typed inputs and the existing native prose acceptance criteria remain separate.

## Follow-up: distinguish a timeout from a wrong rule

The original revision fixture timed out in both arms. In a fresh isolated batch I reran just that known fixture, holding source/model/resource limits fixed with a matched 45-second standalone request timeout. Both requests completed (15,916 ms direct; 13,548 ms compiled). The exact result was J1 and J5. The direct model included J3 at exactly 8 in spite of the revised strict upper bound. The compiled arm proposed unsupported lower operator semantics and non-numeric bound text (`"At least 5"`) with a wrong exclusion tag; the evaluator refused rather than producing an answer. This isolates a semantic error, not merely a slow response. It does not establish the full-app 45-second gate, and the repeated case is not added to the original score or treated as a holdout. Group cleanup was confirmed. For exact replay, use the same experiment in a disposable checkout, replace `cases-a.json` with `revision45-case.json`, apply the two-line change in `revision45-native.patch`, then run group A only.
