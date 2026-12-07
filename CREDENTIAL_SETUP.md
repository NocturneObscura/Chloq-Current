# Replacement credentials and local greetings

The app now uses ~/.chloq/replacement-v2/ by default (explicit config profile).
The old ~/.chloq/keys.enc and its backup are not migrated, replaced or deleted.
Environment-selected stores still take precedence, including isolated tests.
No key from chat was saved. A new random master.key and encrypted keys.enc are
created only when the user deliberately saves a credential in the local form.

Select Gemini or NVIDIA, enter a newly rotated matching key, then Save.
Provider mismatches and unsupported providers are rejected. Saved lists contain
masked values only. Cloud execution errors and save errors are displayed rather
than hidden behind an HTTP status. Unsaved NVIDIA keys are not sent as Gemini
credentials; NVIDIA credentials must be saved before use.

The configured Gemini model now uses the Flash-Lite alias that passed the direct
provider smoke test. Alias resolution can change; executed modelVersion is
recorded where supplied. A successful direct test does not prove full fallback.

Greeting-only messages such as "wasup" use local:greeting-rule. This returns a
fixed greeting without an LLM, cloud call, web lookup or model loading. It is not
an inference benchmark, calibration evidence, or a general conversational model.
Additional questions and images do not use this shortcut. Private mode continues
through its separate fail-closed execution path.

Other simple requests can still route cloud when no local model fits physical
RAM, temperature or reserve policy. Simplicity does not remove resident weights.
Routing notes now explain that distinction. Hard safety thresholds are unchanged.
