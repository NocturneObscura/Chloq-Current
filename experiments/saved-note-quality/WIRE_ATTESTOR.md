# Saved-note prose: verify the worker received what was intended

Experimental input observer, not a model change. The historical native
Indigo case retrieved the current note and still returned `Lark, Fern`: Lark
is right on the excluded 8 kg boundary. A manual final-message restatement
gave `Fern` in two diagnostic trials. Static system guidance, changing the
reference label, and greedy decoding did not reliably fix the failure.

Before attributing an accuracy change to a new prose intervention, run
`attestSavedNoteWire` independently on each answer trial. Start with
`node --test wire-attestor.test.mjs` from this directory. The attestor never
reads expected answers or makes calls. It compares actual native preflight
and generation `messages` arrays against an independently constructed
expectation. In particular, matching but wrong captures do not pass.

- `expected.selection`: read back the **actual approved** fixture selection
  before the trial via the existing store authority. Supply `projectId`,
  `revision`, and notes in selection order. Project each real note to
  `id`, `revision`, `text`, `approved`, `policy`, and
  `source: {id, excerpt}`. Never derive this input from a wire capture.
- `expected.history`: original admitted user and assistant turns in order,
  not normalized, shortened, or regenerated. `expected.request` is the
  predeclared final request for that arm; `expected.systemInstruction` is
  the independently pinned system instruction or `null` when absent.
- `template` and `generation`: take the decoded message arrays from the
  actual local tokenizer preflight and native generation for the **same**
  trial. Missing or different preflight data is not positive evidence.
  Capture each edge independently and use only synthetic fixtures.

The result reports a fixed refusal reason or an exact match, not note IDs,
prose, answer text, or wire bytes. This checks input content, roles and
ordering; it does not authenticate whoever supplied the captures, prove
native execution, verify egress/thermal/cold-state/cleanup, or grade a model
answer. Discard raw captures from Git. For stale/over-budget controls the
absence of generation needs separate observation, not a fabricated match.

The seven tests execute CHLOQ's real message-construction code without a
model. The present sandbox has no eligible native runtime, so no new prose
accuracy result was measured. No application, existing frozen corpus,
grader, or privacy gate is modified by this experiment.
