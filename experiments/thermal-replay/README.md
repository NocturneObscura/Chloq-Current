# Offline CPU-temperature safety replay

This is a decision test, not a thermal recording, live inference, or a
release gate pass. The harness calls the existing hardware-admission
function with data. It does not mock the host sensor, start a runtime,
take a reservation, or change any production configuration.

- Real observation: the [hosted Linux preflight](https://github.com/NocturneObscura/Chloq-Current/actions/runs/47985669268)
  recorded 6,995 MiB available and **no CPU temperature**. Replaying that
  row refuses admission.
- Recovered controls: [the earlier native diagnostic](../../docs/evidence/CLOUD_NATIVE_ALPHA_2026_11_23.md)
  explicitly labels the 45°C and 85°C values as simulated. Here both use
  the same synthetic 7,000 MiB RAM input to isolate the thermal decision.
  45°C passes this narrow check; 85°C refuses.
- New boundary controls: 84.9°C passes; 85.1°C refuses; 45°C with unknown
  available RAM refuses. These are synthetic, not measurements.
- The recovered November 20 audit uses fake sysfs to reproduce the older
  72°C/91°C selection issue. The current sensor-selection tests pass:
  the hotter CPU sensor wins, GPU/generic ACPI readings do not establish
  CPU temperature, and an incomplete CPU reading fails closed.

The available Ryzen kit does **not** record temperatures. No measured
Ryzen CPU trace was verified among the sources inspected here. Even a
verified old trace would only test decisions offline; actual machine
temperature and RAM must be observed for live qualification. None of
these results authorize a model run with simulated inputs.

Reproduce from this branch:
```sh
node experiments/thermal-replay/replay.mjs
node --test tests/thermal-selection.test.mjs
```
