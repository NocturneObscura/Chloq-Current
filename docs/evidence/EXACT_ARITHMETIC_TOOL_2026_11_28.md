# Exact local arithmetic

The earlier [two-seed comparison](INTACT_ANSWER_TRANSPORT_2026_11_28.md) showed
repeated calculation and combined-constraint errors even with the stronger
direct worker. This increment adds a deterministic solution for standalone
literal expressions. It does not infer equations or verify external facts.

With `CHLOQ_ARCHITECTURE_V2=1`, `Calculate (2 + 3) * 4` goes through the
existing local tool graph. The grammar admits complete expressions up to 160
characters with signed integer or decimal literals, the four arithmetic
operators and parentheses. Values are exact terminating decimals or reduced
fractions. Undefined arithmetic is unavailable. A mixed request or one that
depends on conversation, retrieved evidence or supplied notes does not gain a
calculator shortcut. The tool graph checks the literal binding, shared request
authority, temperature, cancellation and RAM reservation.

## Verification

- The four focused regressions failed before implementation. The full focused
  set subsequently passed 70 tests. It covers exact values, grammar refusal,
  literal-only binding and normal HTTP orchestration without model dispatch.
- An HTTP control with the prior instruction “Round the next result up to the
  next integer” sent the current calculation through contextual planning. The
  same request with empty history used the calculator.
- Three hundred seeded expressions agreed with an independent Python
  `Fraction` oracle. It checked numeric value and normalized decimal or reduced
  fraction representation.
- The full `npm test` commands exited successfully, with 1,255 passing tests in
  the canonical checkout and 1,228 in the mirror.
- The installed preview returned the exact expected value for all 12 literal
  HTTP cases, with a 358 ms median and a 355–382 ms observed range under the
  constrained cloud test. There was also a successful private-mode control,
  an unavailable division-by-zero result, and a refused cancelled request. An
  86°C synthetic reading stopped execution. No model was mounted, and the
  observer recorded zero native dispatches, external attempts, credential
  reads or unreleased RAM reservations. The installed app exited cleanly.

[Focused regression results](/workspace/transfers/chloq-exact-arithmetic-20261128/focused.log) ·
[Admitted history control](/workspace/transfers/chloq-exact-arithmetic-20261128/prior-history-control.json) ·
[Independent oracle results](/workspace/transfers/chloq-exact-arithmetic-20261128/oracle-results.json) ·
[Canonical test log](/workspace/transfers/chloq-exact-arithmetic-20261128/canonical-verified.log) ·
[Mirror test log](/workspace/transfers/chloq-exact-arithmetic-20261128/mirror-verified.log) ·
[Installed HTTP receipt](/workspace/transfers/chloq-exact-arithmetic-20261128/installed-check/state/result.json)

## Combined-constraint experiment

In a retained benchmark case, Qwen picked Teal on both seeds. Teal measured
10 cm and cost 8 tokens, exceeding the 5-token budget. Dune was the only
candidate that met both limits. A diagnostic checker evaluated each limit
against manually transcribed values, selected Dune, and passed seven other
controls. A candidate with a known failing value is ruled out. A candidate
with a missing value can block a claim that another candidate is the unique
winner.

This experiment extends the owner's June 19 division of work in CHLOQ. The
user assigned the local/cloud ratio to a mathematical algorithm and gave
the small model the work of organizing tasks. The checker applies the same
division to a different problem. The earlier model-enumeration experiment
passed zero of 20 paired cases in both arms. Before adding prose support,
test whether each candidate, value, unit and rule can be traced to the input
and whether missing facts survive extraction. Compare whole answers against
direct inference on fresh paired cases. The current checker is a standalone
diagnostic using supplied structured records.

[Original June 19 discussion](/workspace/attachments/e0248f19-1b46-460d-a9fe-dc4d8652e90a/1Conversation.md:439) ·
[Earlier enumeration results](../ENUMERATION_COMPARISON_FINDINGS_2026_10_04.md) ·
[Checker and fixture](/workspace/transfers/chloq-exact-arithmetic-20261128/constraint-probe.mjs) ·
[Per-constraint results](/workspace/transfers/chloq-exact-arithmetic-20261128/constraint-probe-results.json)

## Updated private Linux software preview

The archive was rebuilt from an isolated allowlisted source snapshot and
verified against its manifest after extraction and again after cold install.
The current checkout and the earlier preview are retained. The feature flag
lets operators opt in to exact calculations. The results cover explicit
expressions. General word-problem reasoning, combined constraints and
target-device acceptance remain open.

[Updated archive](/workspace/transfers/chloq-exact-arithmetic-20261128/build/chloq-local-preview.tar.gz) ·
[Build receipt](/workspace/transfers/chloq-exact-arithmetic-20261128/build/build-receipt.json) ·
[Install receipt](/workspace/transfers/chloq-exact-arithmetic-20261128/install-receipt.json)
