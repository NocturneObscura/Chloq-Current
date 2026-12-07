# Live evidence checks and local specialist study

2026-11-28. Current source is the local `deployable-local-beta` checkout at
`dd863cf` with the reviewed working changes. There are two evidence scopes
below. The app changes use synthetic HTTP and browser-logic fixtures. The model
comparison ran real local inference in an isolated installation.

## App repairs

- In live Balanced text, the planner could omit retrieval for an explicit
  “Search the web for…” request and still issue a plan. CHLOQ now checks consent
  before planning and refuses a model plan that leaves out retrieval. It keeps
  the draft and explains the refusal. When planning fails and CHLOQ uses the
  existing intact fallback, the issued task still requires web evidence. A
  worker request with narrower consent cannot turn it into an unsourced
  completion. The guard covers a narrow set of foreground search commands.
  Implicit freshness, follow-ups and source relevance still need work.
- Refused plans were leaving an unpublished record until the request deadline.
  The planning lease now reclaims its slot and clears its key on release.
  Published plans retain their existing deadline and replay behavior.
- The normal browser chat previously forwarded Sandbox slider values as live
  telemetry. It now sends those values only with the sandbox preview. The
  normal chat obtains host metrics and the worker still rechecks native
  admission. The API's separate acceptance of caller metrics remains open.

Tests reproduced missing consent enforcement, fallback evidence loss,
unpublished record retention and simulated metrics entering live chat.
Focused HTTP and browser-logic checks confirm the repairs. Both full npm
suites passed, with 1,247 canonical and 1,220 mirror Node tests. The web cases
use synthetic transports and do not measure live search quality.
[Software test records](/workspace/transfers/chloq-live-evidence-guard-20261128)

## Question and execution

Can a Qwen 2.5 0.5B helper choose evidence that lets the same SmolLM3 3B
worker answer more accurately or cheaply? Compare keeping all records, taking
the top two by token overlap, and asking Qwen for up to two exact source IDs.
The last two arms pass whole selected records. Invalid IDs or invalid output
produce an empty packet. Every final worker uses the same answer contract.

Eight fictional cases cover revision dates, unresolved conflict, missing data,
authority, aliases, negative status and a two-source calculation. The protocol
and scorer were hashed before inference, with fixed seeds 17 and 29. The
pinned code-only installation is the historical worker snapshot at `8e3728b`,
so the experiment measures standalone worker strategies. Four owned
containers ran on 4 CPU and 8 GiB limits with swap and external networking
disabled. The 45°C reading is a diagnostic fixture. The pinned model hashes,
native identities, output receipts and helper input hashes were checked.
There were 68 native dispatches including four warmups, zero OOMs, zero
detected external or credential access attempts, and clean container removal.
[Frozen protocol](/workspace/transfers/chloq-local-evidence-specialist-20261128/PROTOCOL.json) ·
[Run and scoring receipts](/workspace/transfers/chloq-local-evidence-specialist-20261128/INDEPENDENT_CHECK.json)

## Result

| Strategy | Whole answers | Required source sets present on supported cases | Median wall component | Median CPU component |
| --- | ---: | ---: | ---: | ---: |
| Full context | 2/16 | 12/12 | 3.68 s | 10.10 CPU s |
| Token overlap, two records | 0/16 | 6/12 | 2.72 s | 7.39 CPU s |
| Qwen-selected records | 0/16 | 0/12 | 3.64 s | 7.72 CPU s |

Whole requires a completed answer with the exact answer, response structure and
source IDs. The frozen scorer credited one abstention after an invalid selector
gave it an empty packet. The written protocol counts invalid selectors as
misses, so the reported specialist score is zero. Both scores and the affected
case are preserved. Every Qwen output was fenced, and only three would have
met the ID and count rules even after removing the fence. None of those three
contained all required evidence for a supported case. For intact full context,
7/16 returned the correct answer value in a parseable object when fences were
examined descriptively. Strict whole accuracy remained 2/16.

The apparent cost of the specialist arm mainly reflects Smol receiving empty
packets. The wall and CPU totals add measured serial components from separate
warm blocks. They omit in-app model switching and can be affected by prompt
cache and order. The experiment cannot establish laptop latency, a general
model ranking or the value of all specialist roles.

## Decision and next work

Keep the helper and the fixed top-two filter out of production. Preserve the
admitted evidence when it fits. The strongest direct arm still missed most
answers, including all four abstention checks. The observed loss from cutting
evidence and the low direct score make executor qualification more valuable
than another selection layer. Next compare a stronger pinned intact worker
against Smol on fresh cases, with semantic adequacy, source attribution and
output format scored separately before computing whole accuracy. Test
deterministic evidence extraction on genuinely structured data in a separate
arm. Keep the private alpha holds pending repeatable useful answers and target
native acceptance. [Alpha acceptance sequence](ALPHA_CORRECTION_REVIEW_2026_11_28.md)
