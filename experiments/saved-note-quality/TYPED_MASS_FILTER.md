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

Not integrated. A trusted adapter must authenticate the selected approved
note and independently resolve the still-active rule, bind both to the
same interaction, use structured user-authorized inputs only, and recheck
current authority before publishing. This function compares revision
bindings already supplied by that adapter; it cannot authenticate them.
Do not derive typed fields from model output or call this evaluator on
unstructured note text. Do not silently fall back to a plausible range
when a previous rule cannot be resolved. The ordinary prose case still
requires measured model-quality work. Main and shipping gates are unchanged.
