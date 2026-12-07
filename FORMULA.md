# Hardware-only formula v1

This implements a new conservative heuristic, not a recovered historical formula
or a benchmark-calibrated claim of intelligence, speed or correctness.

Let U be CPU usage (%), A available physical RAM, M total physical RAM, T CPU
temperature (C). Define:

```
c = 1 - U/100
r = A/M
t = clamp((90 - T)/50, 0, 1)
H = round(1000 * (c*r*t)^(1/3))
```

The 40C comfortable reference and 90C thermal reference are explicit heuristic
parameters. Equal geometric aggregation is a transparent baseline, not learned
weights. Each component is bounded [0,1]; missing/out-of-range readings set its
headroom to zero. Invalid/contradictory RAM is not extra capacity. An exhausted
resource drives H to zero; improvements in unrelated resources cannot hide it.
H is non-decreasing with CPU/RAM/thermal headroom and independent of complexity,
battery charge, model size, prompt text and cloud token prices.

Compatibility local routing score = min(0.9, H/1000), followed by the existing
CPU and user RAM-reserve caps. This is not a percentage of tasks guaranteed to
execute locally, a RAM reservation, predicted quality, or calibrated probability.
The complementary cloud number is only UI policy metadata, not cloud capacity.

Task difficulty and capability constraints remain separate in routeTask and
model selection. Actual model-file availability, cold/resident RAM admission,
temperature checks, image support, privacy policy and rare-9B opt-in gates remain
authoritative. Compile/synthesis has no bypass. Laya remains shadow-only.

API plans expose hardware_capacity with version, score, components, input quality,
is_calibrated=false, complexity_included=false and local_admission_override=false.
C1/C2 remain pressure displays; C3 is estimated difficulty for display only.
The UI labels the 0-1000 value as an uncalibrated hardware-headroom heuristic.

Regression evidence: tests/formula.test.mjs checks complexity independence,
separate difficulty routing, bounds, monotonicity, exhaustion, malformed metrics,
available-RAM reserve semantics and synthesis bypass prevention. Full integration
suites must also pass. Real-model latency/quality calibration remains pending;
changing this score cannot make a model fit insufficient physical RAM.
