# Local browser quality gate — frozen first-turn control

This is a private acceptance kit, **not a result**. Keep this kit in the test
operator's checkout, not in model inputs. Corpus SHA-256:
`68bb27bd04e1b44777f54436c9a2c92cee08b9b716f17953a7ea1f005c0c45ec`.
A software fixture's success does not qualify inference. These newly authored
cases are frozen from CHLOQ tuning at this point, not known to be unseen by the
upstream model during pretraining.

On a qualified Linux host with a reviewed native runtime and verified
`smollm3-3b` files, run the **same** experimental source
`35553b2e223621bfc1d73b4a9e02ad9239997225` in both arms. Set
`CHLOQ_EXPERIMENT_DIRECT_LOCAL_FIRST_TURN=1` only for the candidate; leave it
unset for baseline. Use fresh app state, default deadline, no cloud/search
credentials or egress, separate empty data roots, and the same physical power
profile, model hash, and runtime hash in all trials. Freeze those details before
scoring. Do not force the app to report that missing telemetry is ready.

From this kit's checkout, run:

```sh
node experiments/frozen-browser-quality/probe.mjs PORT baseline mixing
node experiments/frozen-browser-quality/probe.mjs PORT candidate mixing
```

Run all six case IDs in each arm, with exactly three independently cold trials
per case (18 per arm). No retries after inspecting a result. Randomize order across matched isolated starts, record warm repeats
separately, and independently record that the model process was not resident at
cold start and actually stopped after each trial. The probe checks public model
readiness, explicit Local Only permissions, and the server-issued interaction;
it does not prove genuine temperature readings, OS egress denial, warm/cold state
or native cleanup. The real API does not emit an affirmative native-inference
flag on every normal worker result, so an independent OS/runtime receipt must
cover actual inference as well as these checks.

Decision: a candidate pass on this limited screen requires all six exact
answers in every cold repeat, each within the original 45-second end-to-end
budget and with zero external egress or unconfirmed cleanup. The only text
normalization is trimming surrounding whitespace. Refusal, timeout, wrong
model and incomparable pairs are counted and reported, not dropped; report
baseline failures separately and claim speedup only for matched cold pairs with
the same plan eligibility, model and host. These cases do **not** qualify
saved-note reasoning: independently test the latest approved note combined with
still-active earlier rules in the actual browser app, including held-out
boundary cases. Predeclare the exact acceptable answers before running.
