# Routing diagnostic checkpoint

Instrumentation only: routing rules were not changed during this diagnostic.
Each non-private model task now exposes routing_trace with hardware admission,
user reserve, capability policy, candidate state and RAM budgets. Context and
quality fit are explicitly unmeasured. Tool traces identify that no LLM is used.
Private execution remains on its separate no-log path.

Twenty fixed synthetic prompts, heuristic decomposition, planning only:
- Current-host snapshot (~3436 MB available): 6 local / 15 cloud subtasks.
- Synthetic 12 GB available control: 19 local / 2 cloud subtasks.
There are 21 subtasks across 20 prompts. These are not answer-quality results.
The counter no_memory_candidate considers all registered tiers, not task-fit
candidates; a fitting 1B does not mean the preferred 3B or coding tier fits.

Real 1B synthetic smoke run, verified SHA-256 and safe admission:
- Uppercase hello: HELLO, exact pass, 3752 ms including startup/check overhead.
- Days in a week: 7, exact pass, 1281 ms.
- Correct recieve: receiving, exact failure, 1335 ms; expected receive.
Observed after-request available RAM: 2764-2852 MB; temperature: 71.1-74.9 C.
These are snapshots, not true peak RAM, model RSS or pure token-generation times.
One tiny failed correction is enough to reject any claim that this worker's
text-cleanup capability has been validated. No learned quality model is fitted.

Full regression suite: 38 Node subtests passed, plus existing contract checks.
No paid cloud calls, private prompts, additional downloads or repository pushes.
