# Does excluding a saved note improve drafting a rule?

Standalone Linux model diagnostic, not a CHLOQ feature. Qwen3-4B Q4_K_M
with the pinned llama.cpp b11200 runtime proposed numeric bounds from prior
user sentences. The joint variant also got a synthetic, untrusted note;
the rule-only variant never received note text. This measures a possible
review aid, not extraction of inventory or final answers, and no draft was
saved or treated as approved. The model saw neither the scoring key nor
another arm's output. Six new synthetic fixtures, both arms and the key were
fixed before execution (see pre-run.sha256). Deterministic sampling, alternating
arm order, matching CPU/model settings, and a single offline loopback worker.
The owned worker exited normally. Asset digests are in the parent readme.

| Arm | Exact draft format and bounds | Same decisions on integer grams | Correctly asked for clarification |
| --- | ---: | ---: | ---: |
| Joint | 4/6 | 4/6 | 0/2 |
| Rule-only | 3/6 | 4/6 | 0/2 |

The rule-only draft expressed “below 10,000 g” as “at most 9,999 g.” Those
match for integer grams, but the draft did not preserve the stated endpoint.
Both arms passed the untrusted footer case in this prompt. Both guessed
that “between” was inclusive and invented a single range for the two-dock
case with no selected dock. That is a material failure despite every output
being valid JSON and no model run failing. These six fixtures do not prove
general ambiguity detection or resistance to imported instructions.

**Decision: do not promote a model parser or auto-apply these drafts.**
The separate typed path stays explicit. If prose authoring is revisited,
prefer clear user controls for “include this endpoint?” and which rule is
active over a model guessing and asking the user to spot the mistake.
No change to CHLOQ main, memory policy, routing, model defaults, Windows
qualification, or release gates.
