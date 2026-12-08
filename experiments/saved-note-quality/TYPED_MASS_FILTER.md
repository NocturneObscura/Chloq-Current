# Experimental saved-note mass filter

The known failure was not retrieval: the assistant used the current Indigo
note, but kept Lark at exactly 8 kg even though the earlier rule said more
than 8 kg and less than 12 kg. With synthetic, explicitly typed integer-gram
rows and a separately supplied typed rule, this evaluator returns only Fern.
It does not round, guess units, use a model, or consult the network.

`node --test mass-filter.test.mjs` covers that reproduced example, strict,
inclusive, and half-open endpoints, empty matches, duplicate or malformed
rows, and stale note/rule bindings. It preserves note order. An application
can render an empty successful result as NONE; it must not render a refusal
as NONE.

No app route or UI is connected. The branch-only internal adapter runs the
filter through CHLOQ's existing snapshot manager and recall lease. It takes
exactly two explicitly selected local-only approvals in one interaction: a
compact JSON note with kind `mass-rows-v1` and a separate compact JSON rule
note with kind `mass-rule-v1`. It uses persisted source revision identities;
prose and ambiguous JSON (including duplicate keys) do not enter the filter.
The snapshot manager checks authority before the filter and again before
returning its result. Revoked authority discards an already-computed answer.

`node --test selected-mass-filter.test.mjs` exercises the existing snapshot
and privacy code with an in-memory store fixture. It checks strict bounds,
wrong interaction, private scope, unapproved rules, invalidation, outbound
refusal, and stale authority at publication. This is not a disk-store or
request-path test. The typed rule must be deliberately selected, not extracted
from earlier chat.
Do not derive typed fields from model output or call this evaluator on
unstructured note text. Do not silently fall back to a plausible range
when a previous rule cannot be resolved. The ordinary prose case still
requires measured model-quality work. Main and shipping gates are unchanged.
