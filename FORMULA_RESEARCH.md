# CHLOQ Hardware Capacity Formula Research

Status: design research only. No production code is changed by this document.

Historical diagnosis: the early claim below that task complexity directly changes
the implemented local ratio is superseded. Current code uses a hardware-only
geometric headroom heuristic; the proposed bottleneck/cross-coupled alternative
still needs measured comparison. See [current context](docs/CONTEXT_CURRENT.md)
and [the implementation contract](FORMULA.md). Preserve proposal versus evidence.

## Decision in one paragraph

The first-stage quantity must be a device-capacity state, not a prompt score.
The current `hardwareVector.js` violates that boundary because `c3 = complexity`
directly changes `localRatio`. It also lets CPU, RAM, and task simplicity
compensate for one another. The recommended replacement is a bounded capacity
vector plus a conservative scalar envelope: each resource is normalized against
an explicit safe operating limit, uncertainty is subtracted, reservations are
charged before admission, and the final scalar is the minimum of the resource
budgets rather than a weighted average. Task/model demand is measured separately
and compared against this capacity in a second-stage admission function.

## 1. Scope and boundary

Let the observed device state at time `t` be `x(t)`. The capacity function
returns:

```text
C(t) = { cpu, ram, swap, thermal, power, confidence, age, cliffs }
```

`C(t)` may depend on the operating system, current workload, active reservations,
resident model, and sensor quality. It must not depend on prompt text, token
count, task complexity, reasoning type, image presence, or desired answer
quality. Those belong to a demand vector:

```text
D(task, model) = { cpu, ram, swap, thermal, power, latency, confidence }
```

The second stage asks whether `D` fits safely inside `C`; routing may then add
quality, privacy, network, and latency policy. A single scalar is useful for UI
and coarse gating, but it is not sufficient for correct admission.

## 2. Evidence from the assembled system

The source-of-truth and assembly report describe an 8 GB-class laptop, one
resident local model, a reservation ledger, and a required reserve/revalidate/
execute/release lifecycle. The current registry estimates roughly 2.8/5.6/6.1
GiB resident weights for 3B/7B/9B, plus task working sets. The current formula
uses a 60/40 CPU-temperature average, RAM percentage, and a 30% task-complexity
term. `headroomReserve.js` adds a second ratio cap, while routing applies a
global hysteresis value. These layers are useful safety patches but are not one
coherent capacity model.

Important corrections:

1. “Free RAM” is not safe RAM. Use available RAM where the OS exposes it, then
   subtract OS reserve, resident model, active reservations, and uncertainty.
2. A high capacity score cannot safely cancel a thermal cliff, swap storm, or
   missing sensor. Weighted sums are therefore unsuitable as the safety gate.
3. A current temperature is insufficient. Thermal trend, persistence, and
   throttle evidence matter because a cool device can be heating rapidly.
4. Battery percentage is not compute capacity. AC state, discharge power, and
   a low-battery policy affect willingness to run, not whether RAM exists.
5. Model size is not task complexity. It is a concrete resident/working-set
   demand and must be charged in the second stage.
6. “Foolproof” is impossible without validated sensors, workload benchmarks,
   and an explicit fail-safe policy. The target is bounded conservatism and
   measurable false-admission/false-rejection rates.

## 3. Common normalization

For every resource `j`, define a safe residual budget `b_j > 0` in native units
and a predicted residual `r_j`. Define a utilization fraction:

```text
u_j = clip((r_j - floor_j) / b_j, 0, 1)
```

Here `u_j = 1` means the safe budget is fully consumed and `u_j = 0` means
there is no observed consumption above the floor. For capacity we use
`a_j = 1 - u_j`. Dimensions disappear only after each term is divided by a
same-resource budget; never add MB, degrees, and percent directly.

For noisy measurements, maintain an exponentially weighted median/mean and a
robust deviation `s_j`. With confidence multiplier `k` (default 2), reserve
against the upper estimate:

```text
u*_j = clip(u_j + k * s_j / b_j + q_age(age_j), 0, 1)
```

`q_age` grows to 1 as a reading becomes stale. Unknown values do not become
zero: a missing safety-critical sensor produces an explicit penalty or a hard
cliff, according to policy.

## 4. Candidate formulations

### Candidate A: interpretable weighted baseline

```text
A = 1 - (w_cpu*u*_cpu + w_ram*u*_ram + w_swap*u*_swap
         + w_temp*u*_temp + w_power*u*_power)
```

with nonnegative weights summing to one, then `A = clip(A, 0, 1)`. Thermal and
swap cliffs are applied before the score. This is easy to explain and useful as
a benchmark, but it permits compensation: abundant RAM can hide dangerous CPU
or thermal pressure. It should not be the admission gate.

### Candidate B: geometric capacity

```text
B = product_j (1 - u*_j)^(w_j)
```

This penalizes a weak dimension more than A and becomes zero when any dimension
is exhausted. It remains sensitive to arbitrary weights, can become too
conservative when many correlated sensors are included, and is harder to debug.

### Candidate C: robust bottleneck envelope (recommended)

For each resource maintain a safe residual capacity, not just a score:

```text
cap_j = clip(1 - u*_j, 0, 1)
E = min_j cap_j
```

The scalar envelope is the bottleneck. Add a soft aggregate only for ranking or
UI explanation:

```text
R = E * exp(-lambda * sum_j w_j*u*_j)
```

`E` remains the safety gate; `R` cannot exceed `E`. Use resource groups to avoid
double-counting correlated signals: CPU/load, memory/swap, thermal, and power.
Within a group use the maximum adjusted utilization; across groups use the
minimum capacity. This is both monotone and resistant to a dangerous dimension
being averaged away.

The capacity result is therefore:

```text
C.scalar = E
C.rankScore = R
C.vector = {cap_cpu, cap_ram, cap_swap, cap_thermal, cap_power}
```

`rankScore` is not permission to exceed `E`.

## 5. Proposed measurable signals

### CPU and sustained load

Use short-window utilization plus a longer EWMA and load-per-core. Let
`cpuPressure` be the larger of the normalized sustained utilization and a
calibrated run-queue pressure. A 200 ms sample alone is too noisy. Keep a
5–30 second history and use the upper confidence estimate.

### RAM and swap

Prefer OS `available` memory. Compute:

```text
ramPressure = (total - available + osReserve + reservations) / total
swapPressure = max(swapInRate / safeSwapRate, swapOutRate / safeSwapRate)
```

Swap activity is a leading indicator. A swap storm is a hard or near-hard
cliff even when nominal free RAM looks acceptable.

### Thermal

Use temperature, slope, sustained high-temperature duration, and throttle flags.
Normalize against a device-specific soft limit and hard limit. A positive trend
reduces capacity before the hard limit; reaching the hard limit forces zero
local capacity until hysteresis recovery.

### Power

On AC, power is normally non-binding. On battery, use battery fraction,
discharge watts, and estimated time-to-low-battery. Apply a policy multiplier
to permissible local work, but never let power availability mask RAM or thermal
danger. Unknown battery state is conservative only when the user policy says
power conservation is safety-critical.

### Confidence and freshness

For each signal store `{value, observedAt, source, quality}`. Quality is lowered
for fallback values, contradictory sensors, and stale observations. Confidence
is reported separately and contributes to the uncertainty term; it must not be
silently confused with capacity.

### Reservations and resident models

The ledger must be charged before a decision is returned. Capacity is evaluated
against:

```text
available_for_new_work = osAvailable - osReserve
                         - residentWorkingSet
                         - activeReservations
```

The registry’s model estimates belong to `D`, not to a prompt-complexity score.
If resident model identity is unknown, use the largest plausible working set or
force revalidation before local admission.

## 6. Safety cliffs, hysteresis, and uncertainty

Hard cliffs return `E = 0` for local work when any of these are true: memory is
below the OS floor, swap-out rate exceeds a validated limit, thermal hard limit
or throttling is active, a required sensor is stale beyond its maximum age, or
the reservation ledger cannot be atomically revalidated. The exact thresholds
must be calibrated per machine, not copied from this document.

Use separate enter/exit thresholds. For example, enter thermal restriction at
`T >= T_enter` and clear it only after `T <= T_exit` for a persistence window,
where `T_exit < T_enter`. Likewise, do not switch a route because `E` moved by
one sample. Route-state hysteresis should be dimension-specific and must never
delay a hard cliff.

An uncertainty interval is more honest than false precision:

```text
C.scalar in [max(0, E - delta), min(1, E + delta)]
```

Admission uses the lower bound. `delta` is derived from recent residual error,
sensor quality, and staleness. If no calibration data exists, use conservative
defaults and label confidence low.

## 7. Second-stage admission and routing

The demand vector is estimated from model benchmarks and request metadata, but
it is not fed back into `C`:

```text
fits(D, C) iff for every resource j:
    D_j + uncertainty(D_j) <= C_budget_j
and no hard safety cliff is active
and policy/privacy/network constraints pass
```

For a candidate model, include resident weight, KV cache/context working set,
temporary buffers, expected CPU seconds, and expected discharge power. Reserve
the predicted amount, re-read sensors, then admit. On failure, release and
re-route. This is where model tier and task complexity belong.

## 8. Pseudocode

```text
measure = collectSensors()
history.update(measure)
signals = robustEstimate(history)

if hardCliff(signals):
    return capacity(scalar=0, confidence=signals.confidence, reason=cliff)

for group in [cpu, memory, thermal, power]:
    adjusted[group] = clip(normalize(group, signals)
                            + uncertainty(group, signals), 0, 1)

cap = {group: 1 - adjusted[group] for group}
envelope = min(cap.values())
rank = envelope * exp(-lambda * weightedMean(adjusted))
return {vector: cap, scalar: envelope, rankScore: rank,
        confidence: confidence(signals), interval: uncertaintyBand(cap)}
```

```text
capacity = observeCapacity()
demand = estimateDemand(task, model, context)  // second stage only
if !fits(demand, capacity): route cloud or choose a smaller model
else:
    ledger.reserve(atomically, demand)
    capacity2 = observeCapacity()
    if fits(demand, capacity2): execute; finally release()
    else release(); retry with alternate route
```

## 9. Calibration methodology

Calibrate each device and model tier with controlled workloads: idle, CPU-only,
RAM allocation, model load, generation at several context lengths, concurrent
requests, battery discharge, and thermal soak. Record latency, tokens/second,
peak RSS, available RAM, swap-in/out, temperature and slope, throttle state,
power, success, and quality. Fit safe budgets to a target false-admission rate;
do not optimize only average throughput. Hold out time-separated traces and
stress cases. Recalibrate after kernel, runtime, model quantization, or battery
changes.

## 10. Adversarial and property tests

- One resource reaches zero while all others are healthy: capacity must be zero.
- RAM appears free but swap-out is rising: memory group must fall.
- Temperature is cool but rising quickly: thermal capacity must fall.
- All sensors are missing or stale: no optimistic local admission.
- Fallback metric is present: confidence falls and the uncertainty interval widens.
- Two simultaneous reservations see the same snapshot: at most one may commit.
- A model load increases resident memory after admission: revalidation must catch it.
- Battery changes AC state during execution: policy updates without hiding cliffs.
- Sensor jitter around a threshold: no route flapping; hard cliffs still trip.
- A prompt changes while hardware is identical: capacity output is byte-for-byte
  unchanged; only demand/routing may differ.
- Increasing a safe resource cannot reduce capacity (monotonicity), while
  increasing pressure cannot increase it.
- Units changed from MB to bytes or Celsius to milli-Celsius: normalized result
  must remain invariant after conversion.

## 11. Ablation plan

Compare A, B, and C on identical traces. Remove one feature at a time: thermal
trend, swap rate, uncertainty, reservations, power, and hysteresis. Report
false admissions, unnecessary cloud routes, time-to-throttle, OOMs, swap
events, p95 latency, energy per completed task, and calibration coverage.
Candidate C is justified only if its added complexity reduces unsafe admissions
without unacceptable false rejection. Otherwise retain the simpler baseline.

## 12. Implementation boundary for later work

Do not modify production routing until telemetry names, units, freshness,
fallback semantics, and model-demand estimates are defined. Introduce a pure
capacity module first, test it with deterministic snapshots, then adapt
`headroomReserve.js` to consume the envelope and adapt routing to call the
second-stage `fits` function. Keep complexity out of the capacity API. The
ledger must become part of the admission transaction, and multi-process use
must replace the current in-process-only ledger with an atomic external store.
