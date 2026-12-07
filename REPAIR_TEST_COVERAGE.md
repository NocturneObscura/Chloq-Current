# Repair-to-regression mapping

A mapping is not proof of complete coverage. "Partial" identifies the untested
branch explicitly; tests with mocked responses do not establish real model quality.

| Repair | Regression evidence | Coverage boundary |
| --- | --- | --- |
| Reservation held until inference finishes | tests/local-runtime.test.mjs: real runtime holds its reservation | Simulated inference; regression assertion checks reservation while response pending |
| Server-wide local serialization | same test; tests/reliability.test.mjs: queue serializes callers | Independent callers, one process only |
| Idle cleanup races | tests/reliability.test.mjs: queue serializes callers; new work cancels pending idle cleanup | Scheduler tested; actual process termination not live-tested |
| Failed output falsely successful | tests/frontend-failures.test.mjs | Production frontend controller with simulated DOM/network |
| Failed dependencies continue | same test | Dependent request must never be sent |
| zram counted as RAM / admission | tests/reliability.test.mjs: hard routing, thermal and RAM boundaries; test_model_registry.mjs | Static admission and mocked hardware |
| Hard thermal gate | tests/reliability.test.mjs: hard boundaries; tests/local-runtime.test.mjs: thermal transition | Simulated sensor transitions from safe to 110 degrees during pending inference, which must abort and release reservations |
| Image dropped on fallback | tests/http-contract.test.mjs | Image-capable provider succeeds; outage must not become text-only fallback |
| Explicit 9B unreachable / model override | tests/reliability.test.mjs: hard boundaries and 9B opt-in; tests/http-contract.test.mjs | Partial: selection assertion depends on available weights; actual 9B execution not tested |
| Cloud fallback requires resident model / wrong status | tests/http-contract.test.mjs | Mocked health/model endpoint; no real cold launch |
| Invalid scores / malformed validator | tests/reliability.test.mjs: validation rejects; tests/local-runtime.test.mjs | Malformed scores/dependencies and model validator output |
| Unsafe global hysteresis | tests/reliability.test.mjs: hard boundaries | Consecutive ratio changes must immediately change routing |
| Search HTML failure skips retry | tests/reliability.test.mjs: web search retries | Also checks missing-result warning; not researcher accuracy |
| Provider deadlines / transport handling | tests/http-contract.test.mjs; test_nvidia_provider.mjs; tests/nvidia-transport.test.mjs; local-runtime timeout assertion | Native adapter with simulated HTTPS socket: total deadline, response cap, interrupted body and empty content; not live provider availability |
| Stale PID kills unrelated process | tests/launcher-ownership.test.mjs | Real unrelated child process survives launcher refusal |
| Misleading metadata / numeric discrepancy | test_hardware_metrics.mjs; test_orchestrator_contract.mjs | Partial: no complete rendered UI parity or numeric-discrepancy regression |
| Credential migration / fail closed | tests/keystore-migration.test.mjs; verify_part_b.mjs | Valid legacy migration, absent/wrong master key, original remains unchanged |
| Local HTTP exposure | tests/local-access.test.mjs; tests/http-contract.test.mjs | Loopback binding policy, Host/Origin/fetch-site checks; not user authentication |
| Invalid ledger budgets (additional review fix) | tests/capacity-boundaries.test.mjs | NaN, infinity, negative/string budgets, duplicate IDs and double spending |

Known gaps above remain tracked rather than being mislabeled covered. Overall
routing quality, extraction fidelity, prompt-injection resistance, model benchmarks
and complete historical intent still need separate evaluation work.

Private execution coverage: tests/privacy-boundary.test.mjs, privacy-http.test.mjs,
and privacy-frontend.test.mjs. See PRIVACY_BOUNDARY.md for the supported boundary
and limitations; simulated inference does not establish answer quality.
