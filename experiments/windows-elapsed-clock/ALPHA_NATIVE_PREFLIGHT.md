# Native alpha preflight, December 8, 2026

Exact source: `7d9e86356fba060ee719b0e5d13a7f0beb5d3ee3`. Read-only
`doctor --profile local --tier 4B --json` sampled the actual managed Linux host at
12:48:59 IST. The explicitly selected existing runtime was recognized and held
as `DIAGNOSTIC_RUNTIME_NOT_PRODUCTION_QUALIFIED` (not an installation error);
its executable hash was
`03ca7cf8c26a7c1ea28f2430c12a8d55f10ca228751513eb7a217db663be4c43`.
Available guarded RAM and CPU temperature were both unavailable. Exit 2;
no inference, launch, reservation, or model staging.

Separate full-file hash checks matched the exact configured registry pins:

| Tier | Verified local basename | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| 3B | `smollm3-q4.gguf` | 1915305312 | `8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e` |
| 4B | `qwen3-4b-q4.gguf` | 2497280640 | `ab27b9bfa375a178d6cba48f3ad892b94b7739659dcc7aae8058ce0ffed6b328` |

The local names differ from registry basenames. Model bytes are not the blocker.
Use the verified files under the exact registry layout on the next qualified
test host. Do not bypass the runtime hold or substitute sensor readings.
Acceptance still needs a reviewed real runtime, real temperature and usable RAM,
and the held-out saved-note and cold-routing runs through the normal app. An
ordinary clean Windows 11 x64 machine is still needed for consumer validation.
