# Model R&D acceptance snapshot

## Current status,October4 IST

Acceptance remains INCOMPLETE. Historical October2 observations below are
preserved,not current host measurements. See
[laptop resumption](LAPTOP_RESUMPTION_2026_10_04.md) for the current increment and
[laptop execution evidence](LAPTOP_EXECUTION_PROGRESS_2026_10_03.md) for later
guarded model trials,including unsuccessful9B paging and3B memory envelopes.
The9B target of5generated tokens/sec over128tokens within180seconds has not
passed. No production admission reduction,weight-training gain,universal
reasoning acceptance or frozen50-case holdout has been established.

Latest hybrid increment: HTTP regression reproduced web fallback losing prior
subtask context; both local-to-cloud and cloud-to-local now preserve bounded
dependency/history context plus untrusted retrieved evidence. Source203/203 and
mirror161/161 plus contract chains passed. Actual guarded Granite no-repack
developmental50-case study:47 completed,3 capped,0 safety halts;unblinded review
15adequate,6partial,29failed. No high-reasoning promotion or production admission
change. See [hybrid readiness](HYBRID_READINESS_2026_10_04.md).

Current-window infrastructure fixes include whole-request cancellation,
bounded provider-body memory,explicit completion contracts and correct selection
of short completed synthesis. Live20-case deterministic coverage is not model
reasoning. Measured source-only prompting and the Bayes speculative comparison
failed quality/speed improvement gates;do not promote them from execution success.

October4 MoE follow-up:15 guarded Granite1B/A400M CLI trials completed with
no safety halt. Disabling runtime weight repacking repeatedly reduced peak
process RSS from about1.40GiB to0.85GiB on one matched correct fixture,at slower
decode speed. Six developmental cases scored2/6adequate in either mode;
one wrong output changed across modes. This is a memory technique finding,
not high-reasoning acceptance,Laya expert prefetch or9B success. See
[MoE experiment](MOE_EXPERIMENT_2026_10_04.md). No production admission change.

Follow-up 2026-10-02 15:33 UTC: power-saver selected through Fedora's existing
power-profile service, verified quiet/schedutil. Two guarded private low-CPU 1B
cases passed: complete 1-through-20 list (9613 ms, 13.825 generated tokens/s,
sampled high 54.4 C) and previously halted near-context READY (25616 ms,
sampled high 55.1 C). Available lows 2090/2100 MB. Battery now unplugged, so
profile-only causality is unproven. Prior unconditional thermal hold is superseded
only for bounded guarded tests under these measured conditions, not sustained
or plugged-in acceptance. 9B remains unresolved. Full 100 tests plus contracts
passed before these runs. No app rollout or admission change.

Updated 2026-10-02 12:24 UTC. Evidence: LOW_MEMORY_RECOVERY.md and
BASE_MODEL_EXPERIMENT.md. This is an interim report, not completed acceptance.

## Verified successes

- Reduced 1B context/batch profile is opt-in, with profile-identity checks and
  template-aware prompt-plus-output overflow rejection inside existing guards.
- Sampled 128-token runs: default 1426 MB peak RSS, reduced 1329 MB; generation
  22.05 and 19.83 tokens/s respectively. Sampling and differing host conditions
  limit causal claims. Both requested lists were truncated, not correct answers.
- Complete 1-through-20 fixture passed cold and warm: 5258/2907 ms, 59 output
  tokens, 26.704/27.263 tokens/s. Warm prompt count reflects cache reuse.
- Scoped context/cancellation/planning tests and full 100-test suite plus
  contracts passed at the most recent source/test checkpoint.
- Pinned base weights inspected without execution; publisher revision/license
  recorded; experiment storage 269060552 bytes of 5000000000-byte budget.
- Low-CPU candidate implemented behind CHLOQ_EXPERIMENTAL_LOW_CPU=1, requiring
  experimental reduced-context 1B: two generation/batch threads, polling off.
  Invalid launcher settings and each warm-identity mismatch/duplicate reject.
  Candidate is not enabled in the running app or live thermally accepted.

## Failures and limits

- Near-context 1B fixture at 11:54 hit 93.1 C; the unchanged 90 C guard
  halted inference and removed the owned runtime. No answer was accepted.
  Sampled RSS 1327.832 MiB and available low 2359.418 MiB are incomplete-run
  observations, not safe admission calibration. Further inference is on hold.
- 1B spelling fixture returned receiving instead of receive. The withdrawn
  text-cleanup role remains a legacy correctness fix, not rollback equivalence.
- Quantized K cache showed only 2 MB sampled difference at short context;
  meaningful savings are not established.
- Existing 9B weights occupy 4286.4 MiB. Its unchanged cold admission requires
  7300 MB versus host total 7198 MB. No intentional 9B benchmark was admitted.
- 9B target of at least 5 tokens/s over 128 generated tokens within 180 seconds
  is UNRESOLVED, not passed or measured failed. Disk-loading options are not
  evidence that the model can run smoothly without resident headroom.
- An earlier mocked HTTP suite accidentally launched a real owned 3B runtime;
  it was stopped and fixture subprocess isolation added. Excluded from metrics.
- No measured full long-context peak, production low-memory default rollout,
  broad model quality acceptance, training or distillation result exists.

## Bounded next acceptance work

The proposed near-context fixture was attempted and thermally halted. Do not
automatically repeat it on the next wake-up or treat cooling at one instant as
proof of sustained safety. Independent metadata/code work may continue without
model execution; resuming workloads needs a justified thermal mitigation and
unchanged protections. No additional inference was launched after the 11:54 halt
through this 12:24 checkpoint. The low-CPU implementation is a testable candidate,
not proof that the host's sustained thermal problem has been resolved.

If safely resumed, prefer a fixed near-context fixture with known expected output, captured
physical-memory lows, sampled RSS, temperature and completion metadata. Launch
only after ordinary admission; reject overflow before generation. Do not infer
fresh prompt processing speed from a cached warm count. Stop on safety limits.
9B requires admissible physical headroom or independently supported calibration;
no tiny 1B fixture justifies relaxing the ledger or 900 MB physical floor.

Verified findings are mirrored; local checkpoints only, no push. Rollback tag
v3.0.1 remains 267f1becd1660eae92827430f58af3576a633a27.
