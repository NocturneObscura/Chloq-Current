# Native policy compilation diagnostic (private, not a release)

A separate CPU-only llama.cpp sandbox compares a direct answer with a model proposing a short typed rule. The experimental adapter consumes the proposal and calls the exact existing quantity evaluator (`backend/typedQuantityExperiment.js`, Git blob `fb9470b5f40f4efb373f85addd8736c5dd487ba2`). In the direct arm, the model sees policy prose and record rows in a stable tuple format. In the compiled arm, it sees only the identical policy prose and an output contract; the code receives the exact typed rows independently. This compare changes both the division of labor and model evidence exposure, not only formatting. It does not test extracting rows from prose or infer that any model-produced policy is approved. No user input, project notes, app process, runtime registration, or thermal reading is used.

The compiler is deliberately narrow: integer quantities, up to one explicit lower and upper bound, one exact exclusion tag, or explicit conflict. It refuses malformed proposals rather than guessing. A valid-looking rule can still be wrong or omit an exception; the adapter is only part of a synthetic trial, not a safe production parser. Five focused software tests cover strict and inclusive endpoints, exact exclusion tags, one-sided rules, explicit conflict, and malformed input. Do not use this to silently turn user prose into authority.

The four frozen fixtures are a strict interval, a partial revision retaining exclusions with a later unapproved draft, negative ordered values, and equal-authority conflict. Score includes both correct selections and expected conflict with no selection. A timeout counts against the intended denominator. Arms run in alternating order within each fresh, warm two-case batch, with all runtime and resource pins inherited from the [prior isolated diagnostic](https://github.com/NocturneObscura/Chloq-Current/blob/11b763481f674c94e90304d099d80dc35f9946eb/experiments/native-no-thermal/README.md). Do not treat these small synthetic results as the full acceptance set, physical-device performance, or CHLOQ-vs-baseline certification.

```sh
node --test experiments/native-policy-diagnostic/compile.test.mjs
bash experiments/native-policy-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf A
bash experiments/native-policy-diagnostic/run.sh /absolute/llama-b11200-bin-ubuntu-x64.tar.gz /absolute/smollm3-q4.gguf B
```
