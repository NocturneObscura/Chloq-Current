# Intact answer transport and routing screen

2026-11-28. This follows the installed preview's wrong-digit correction and
missing-date output. The older source already restored the exact user text as
its sole planned task. The worker then received the pending user turn twice,
once in the authenticated history and once as the plain task message. A
regression through the live HTTP handler reproduced the extra user turn.

The repaired handler uses the verified pending turn for a plain, sole text
task whose issued description matches exactly. Identical past user turns stay
in order. Existing evidence, dependency, project-memory, image and private
paths keep their context contracts. An unbound standalone request retains the
explicit task message. Scope comes from the successful server-side task claim.
The focused suites passed 59 tests after repair, including actual HTTP transport
with synthetic local and cloud providers.
[Before repair](/workspace/transfers/chloq-intact-answer-20261128/transport-red.log) ·
[Focused tests](/workspace/transfers/chloq-intact-answer-20261128/transport-focused.log)

The first full run exposed a fixture that excluded the terminal user turn
from its observation and a synthetic failure that stopped planning in place
of a worker. After correcting both, the tests assert the complete role list
through local execution, Direct Cloud and allowed local-to-cloud fallback.
The final gates passed 1,251 canonical and 1,224 mirror tests, all without
failures, cancellations or skips.
[Canonical suite](/workspace/transfers/chloq-intact-answer-20261128/canonical-full.log) ·
[Mirror suite](/workspace/transfers/chloq-intact-answer-20261128/mirror-full.log)

## Updated software preview

Compared with the prior Linux preview, the rebuilt package changes two source
files and its README. The source snapshot contains exactly 107 allowlisted
files and is independent of the active checkout. The archive and the clean
install passed their pinned integrity checks. The product carries the observed
transport fix. Its manifest remains `release: blocked` and
`qualification: not_performed`.
[Private preview archive](/workspace/transfers/chloq-intact-answer-20261128/build/chloq-local-preview.tar.gz) ·
[Build receipt](/workspace/transfers/chloq-intact-answer-20261128/build/build-receipt.json) ·
[Install receipt](/workspace/transfers/chloq-intact-answer-20261128/install-receipt.json) ·
[Five installed-browser checks](/workspace/transfers/chloq-intact-answer-20261128/installed-smoke.json)

## Model comparison

The frozen diagnostic compares the original full router, the same router with
the transport repair and one explicit keep-it-intact planner instruction, and
one intact direct worker call. The candidate keeps the original validator,
outbound policy, capacity ledger and native startup safeguards. The temporary
planner instruction asks it to keep a single question over supplied facts or
conversation in one task and to preserve independent work. This tests the two
candidate changes together. Its result cannot assign answer gains to either
change individually.

The two smoke-test patterns are exposed probes. Four other correction/record
prompts and one independently specified multi-part prompt are fresh. The exact
answer score trims outer whitespace only and retains blocked attempts. All
arms use the same 3B quant, worker budget, sampler and fixed diagnostic seed.
Every arm uses a separate constrained Linux container with four CPUs, 8 GiB,
zero swap and no external network. The 45°C reading is a test fixture.
[Frozen protocol](/workspace/transfers/chloq-intact-answer-20261128/CASES.json)

| Arm | Exact fresh answers | Exact exposed probes | Median fresh latency | Median fresh CPU | Completed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current routed SmolLM3 3B | 2/5 | 0/2 | 18.31 s | 57.90 CPU s | 7/7 |
| Candidate routed SmolLM3 3B | 1/5 | 0/2 | 20.14 s | 64.77 CPU s | 7/7 |
| Direct SmolLM3 3B | 3/5 | 1/2 | 1.69 s | 3.87 CPU s | 7/7 |

The candidate kept the exact same planned task counts as the current router.
It gained no exact fresh cases and lost the item-order correction. The
blank-owner request took three tasks on both routed arms. Both included the
right word, `UNSET`, plus unwanted explanation. Direct returned the exact word.
Direct also answered the exposed missing date with exactly `Unknown`. All
three arms missed the digit-position correction. The same direct arm got both
independent deliverables in exact order, while the routed answers included
extra formatting. These seven hand-authored cases establish a narrow result.

The receipts contain 64 real native dispatches, including three unscored
warmups. All three containers exited and were removed, with zero OOM kills,
outbound attempts, credential reads, or held reservations at quiescence. The
86°C simulated control refused before any additional native dispatch in every
arm. The candidate missed the criteria for independent confirmation. Its
planner instruction remains a diagnostic variant. The bundled change is the
verified duplicate-turn removal.
[Comparison summary](/workspace/transfers/chloq-intact-answer-20261128/summary.json) ·
[Current routed outputs](/workspace/transfers/chloq-intact-answer-20261128/current/state/result.json) ·
[Candidate routed outputs](/workspace/transfers/chloq-intact-answer-20261128/candidate/state/result.json) ·
[Direct outputs](/workspace/transfers/chloq-intact-answer-20261128/direct/state/result.json)

## Direct Qwen 4B follow-up

A single Qwen3-4B-Instruct-2507 worker answered all five fresh comparison
cases and both exposed probes exactly. It returned `7941` for the digit
correction and `Unknown` for the missing date. Direct SmolLM3 answered three
fresh cases and one exposed probe. Median fresh latency was 2.01 s on Qwen
and 1.69 s on SmolLM3. Both ran in matched isolated conditions with one
diagnostic seed. This follow-up reused the questions from the routing screen
and gives a concrete next candidate for independent confirmation.
[Paired results](/workspace/transfers/chloq-intact-answer-20261128/4b-followup/summary.json) ·
[Qwen answers](/workspace/transfers/chloq-intact-answer-20261128/4b-followup/direct/state/result.json)

## Fresh two-seed confirmation

An independent author produced 12 new cases covering corrections with prior
role history, supplied-record lookup and absence, and computation or combined
constraints. The questions, gold answers, two seeds and scoring rules were
hashed before inference. This run used the repaired preview and measured direct
worker execution. The Qwen registry entry and diagnostic temperature and seed
were isolated from the distributed package.

| Direct worker | Exact answers across two repeats | Corrections | Record lookups | Computation and constraints | Median warm latency by seed |
| --- | ---: | ---: | ---: | ---: | --- |
| SmolLM3 3B | 10/24 | 4/8 | 4/8 | 2/8 | 2.10 s and 2.01 s |
| Qwen3-4B-Instruct-2507 | 18/24 | 8/8 | 8/8 | 2/8 | 2.26 s and 2.15 s |

Qwen scored 9/12 at each seed. It failed the 10/12 total and 3/4-per-family
gates because of repeated computation and selection errors. For example, it
chose Teal when the piece exceeded the cost limit and returned 14 points on
a ticket tally worth 19. The record/absence and correction results support
further qualification of Qwen for those tasks. They do not support promoting
it as a general default. A narrow verified tool path for supported calculations
and a larger paired admission study address different remaining risks.

The results cover 52 native dispatches including four warmups. All four
containers stopped and were removed, with no OOM kills, attempted outbound
calls, credential reads or outstanding reservations. Each 86°C simulated
control refused before another native dispatch. This is constrained Linux
evidence. Physical-laptop and Windows acceptance remain open.
[Fresh protocol](/workspace/transfers/chloq-intact-answer-20261128/confirmation/CASES.json) ·
[Fresh results](/workspace/transfers/chloq-intact-answer-20261128/confirmation/summary.json)
