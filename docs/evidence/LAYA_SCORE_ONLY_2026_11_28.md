# Laya trained on CHLOQ scores

This experiment asks whether an eligible worker will produce the exact
required answer on both prescribed runs. The previous trained prototype
classified the apparent type of the task. Correct classification alone
did not preserve quality when selecting the smallest worker.

## Train and verify

The input is numeric. Each task has five ratings using CHLOQ's existing
1,000-point weighting: reasoning 300, domain 200, ambiguity 150, output
200 and verification 150. An explicit missing-required-fact flag is
supplied with those ratings. The other input is a measured capability
profile for bounded operations, multi-constraint reasoning and
missing-evidence handling. Each of these three capability points comes
from smoothed success frequency on calibration pairs.

The fitted logistic regression uses neither the model name nor a
categorical identity, model size, prompt, device grade or runtime cost.
Names appear in receipts to join scores to measured outcomes. The
experiment used manual task ratings. There is no qualified automatic
feature extractor. Hardware admission and measured runtime cost remain
separate decisions.

The previous 24 prompts supply eight calibration tasks and 16 fitting
tasks. The two seed outcomes per task/profile combine into one exact
success label. The fresh test has 12 prompts in six pairs and three
workers. Leave-one-profile-out folds exclude all target outcomes of
that profile from fitting, while supplying its separate calibration
measurements at prediction time. This tests transfer with calibration
data. The cohorts are small and share some kinds of operations.

The native comparison uses the same isolated CHLOQ preview, four CPUs,
eight GiB, zero swap, a diagnostic native runtime and simulated
temperature. The scoring target is exact fulfillment of the requested
final-answer format. This does not validate a physical device, overall
answer usefulness, model switching or billing advantage.

[Protocol and dataset split](/workspace/transfers/chloq-laya-score-only-20261128/PROTOCOL.md) ·
[Exact numeric features](/workspace/transfers/chloq-laya-score-only-20261128/FEATURES.json) ·
[Data-only trained weights](/workspace/transfers/chloq-laya-score-only-20261128/weights.json) ·
[Portable predictor and reproduction command](/workspace/transfers/chloq-laya-score-only-20261128/README.md)

## Result

All six blocks finished. The 72 fresh scored requests and six warmups
ran locally. No external calls or credential reads were observed. Hot
controls issued no native calls. All isolated containers exited and were
removed with their reservations cleared.

| Held-out profile and task | Brier error (lower is better) | AUC (higher is better) | Above 0.75 |
| --- | ---: | ---: | ---: |
| Learned task + capability scores | 0.2004 | 0.7988 | 0/36 |
| Learned task scores alone | 0.2299 | 0.7028 | 0/36 |
| Learned capability scores alone | 0.2585 | 0.4628 | 0/36 |
| Direct measured-capability rule | 0.1863 | 0.7632 | 12/36 |

The held-out transfer fit ranked stable outcomes somewhat better than the
direct rule. Its absolute probability estimates were worse. With all
three profiles included in fitting, Brier was 0.1860 and the highest
prediction on a fresh task was 0.631. This is below the frozen cutoff.
The fitted policy made no substitutions, preserving the reference's 8/12
answers on each seed and saving zero worker time.

The previous text-based shadow policy made four substitutions and lost
three correct answers per run. The direct measured-capability rule made
two substitutions, both on explicit missing-information cases. It
preserved all reference successes on these 12 prompts and saved an
estimated 1.9–2.0% warm worker time before switches. Its individual
profile scores did include one false-safe call; the fastest qualifying
choice for that task was correct. The rule is an experimental comparison,
not evidence of a universally safe policy.

The fit missed the prospective gate. Keep both candidates in research.
There are only seven distinct task-rating patterns in the 16 fitting
tasks, and this test measures three profiles with independent
calibration data. Collect more measured, varied task/profile outcomes
before trying to calibrate routing authority. Keep physical RAM, thermal
and permission controls independent of the learned score.

The portable scorer reproduced all 36 all-profile predictions, refused
three malformed numeric inputs, and took about 3.1 microseconds per call
when supplying numeric inputs in warmed Python. The timing excludes
rating the task, startup and worker inference.

[Full results](/workspace/transfers/chloq-laya-score-only-20261128/results.json) ·
[Same-case outcomes by seed and held-out profile](/workspace/transfers/chloq-laya-score-only-20261128/outcome-matrix.json) ·
[Portable check](/workspace/transfers/chloq-laya-score-only-20261128/portable-check.json) ·
[Predictor timing](/workspace/transfers/chloq-laya-score-only-20261128/predictor-timing.json)
