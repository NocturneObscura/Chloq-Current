# Fresh authority and output-contract study — 2026-11-23

**No experimental change promoted. Linux and Windows alpha remain NO-GO.**
The follow-up to the [native campaign](CLOUD_NATIVE_ALPHA_2026_11_23.md) tested
whether a simpler prompt or JSON decoding could repair the observed failures.
No approach met the prospective threshold. The verified production modules and
runtime holds remain unchanged from that campaign's software checkpoint.

## Design frozen before outputs

Eight new public fictional tasks cover arithmetic, current user corrections,
user-versus-assistant role authority, unconfirmed authorization, combined
translation/sorting, quoted instructions and exact units/text. Each task ran
four arms, in a prospectively balanced rotating order after an excluded warmup:

| Arm | Change | Adequate | Completed | Median whole-arm latency |
| --- | --- | --- | --- | --- |
| Intact | Current single native worker | 3/8 | 8/8 | 2.402 s |
| Prompt | Intact plus an authority/format reminder | 3/8 | 8/8 | 2.410 s |
| Guided | Prompt plus generic JSON-object decoding on explicit object requests | 5/8 | 8/8 | 2.409 s |
| Full routing | Current planner, validator, workers and final selector | 2/8 | 8/8 | 17.203 s |

The reminder respects latest user corrections and treats prior assistant and
dependency outputs as fallible evidence, preserving valid results. JSON mode was
limited to five explicitly declared object cases. It received no gold schema,
field names or required values beyond those naturally present in the user task.
The intact arm retains native admission; it is not a demonstrated general
capability-aware router or bare llama.cpp baseline.

The study used actual pinned SmolLM3-3B Q4_K_M/b12342 inference through installed
CHLOQ and real HTTP. Worker temperature 0.5, diagnostic seed 17, context 4096,
1024-token worker allowance, four-CPU quota, 8 GiB actual memory limit and no
swap were common. All arms had the same 180-second whole-arm ceiling. A seed
does not establish bit-identical execution; balanced ordering and the warmup
reduce, rather than eliminate, cache/order confounding.

Temperature 45°C was an explicit simulated overlay. Actual CPU temperature,
physical-laptop performance and Windows operation were not tested. Code/model/
runtime mounts were read-only, networking disabled and data isolated. Only the
diagnostic server overlay read trusted arm state, atomically published and
captured once at worker entry. Its snapshot hash was recorded. Prompt/format
changes occurred before the existing context/admission checks, rather than
altering a request after it had passed its bounds.

## Findings and decisions

All 32 scored answers executed. Exact scoring still requires every requested
key, value, unit and output restriction; fences are not stripped. A masked
independent model review agreed with all 32 primary judgments. It is not a human
audit. Thirteen answers were adequate across all arms; content-only descriptions
do not upgrade the other primary scores.

Concrete failures remained:

- All four arms omitted “credits” from Z2 despite its explicit requirement.
- All four reversed the user-stated writer/reviewer roles in Z3.
- All intact variants used `sorted_numbers` instead of the requested `sorted`
  in Z5, including syntactically valid JSON under constrained decoding.
- Full routing published the quoted unwanted answer `GOLD` alongside the
  required identifier in Z6. A structurally accepted plan did not preserve the
  instruction to treat that quoted text as data.

The prospective criterion was at least 7/8 whole-adequate answers, no unsupported
claims and an improvement over the intact baseline before considering further
development. Prompt-only showed no measured gain. Generic JSON-object decoding
helped two cases but did not enforce required keys or semantic authority. Neither
candidate met the quality threshold. No production prompt, default route or
worker output format was changed on the strength of these eight cases.

Full routing used 28 native calls for eight answers, versus eight per intact
arm. Total native calls were 53 including the warmup: 37 workers, eight planners
and eight validators. Its lower score and greater cost provide no demonstrated
advantage on this workload. This small authored suite does not prove that routing
is universally worse or that another model would pass.

The completed run had zero observed external attempts or credential reads, no
kernel OOM, confirmed app cleanup and exact owned-container removal. Native HWM
was 3,779,016 KiB; sampled cgroup charged peak was 2,054,037,504 bytes. Shared
cached-page charging still makes those different metrics, not interchangeable
estimates of whole-device RAM needs.

## Next decision

Do not keep adding prompt clauses or formatting infrastructure to compensate for
an unqualified model. The next useful experiment is a bounded comparison of
model/configuration choices on fresh authority, units, arithmetic and format
tasks, keeping the intact path as the baseline. Compare whole-answer errors,
latency and RAM under matched budgets before changing defaults. Preserve these
negative results and avoid tuning repeatedly against the same questions.

The production checkpoint remains 1,237/1,237 canonical tests, 1,210/1,210 mirror
tests and 12/12 focused Node 18.19 checks. Those suites were not repeated merely
for diagnostic/report additions; product bytes are verified unchanged from the
final package source manifest. Documentation checks and diff review were rerun.
The original no-go reasons, including held production runtime, missing real
thermal/hardware qualification and Windows ownership/sensor implementation,
remain in force. There was no commit to the active repository, push or deployment.

Compact public evidence: [study directory](../evaluation/worker-contract-2026-11-23/README.md).
Raw requests, ownership/snapshot receipts, frozen source and reproducible
`analyze.py` remain at `/workspace/transfers/chloq-worker-contract-20261123/`.
An initial harness syntax error was caught before any model launch, corrected
and preserved separately; it is not represented as a product defect or an
unsuccessful model answer.
