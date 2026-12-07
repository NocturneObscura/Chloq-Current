# CHLOQ 3.0.1

Current infrastructure checkpoint, before adding a 1B model tier.

- Hardware-only headroom heuristic separated from task difficulty; uncalibrated.
- Local greeting utilities, including "wassup bro", explicitly not LLM inference.
- Verified dependency waves, serialized local inference and scoped pre-execution
  memory checks; only CHLOQ-owned runtimes may be released.
- Separate encrypted replacement credential profile; original store preserved.
- Gemini/NVIDIA provider selection and clearer execution errors.
- Offline answer checks, local smoke evaluation and calibration-readiness reports.

Limits: local model inference still requires safe physical RAM/thermal capacity.
No frontier-performance claim, representative calibration, or 1B integration is
included in this checkpoint. Credentials, model weights and runtime logs are not
part of the repository release.
