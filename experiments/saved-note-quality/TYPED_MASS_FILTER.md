# Experimental exact saved-note mass filter

The known failure was not retrieval: the current Indigo note was read, but
the model included Lark at exactly 8 kg, contrary to the strict lower bound.
The experimental deterministic evaluator returns only Fern for that case.
It neither uses a model nor guesses missing units, rules or revisions.

## Try it with the full experimental checkout

Start with `CHLOQ_EXPERIMENT_SAVED_MASS=1 npm start`. Use the existing local
project-memory save flow to explicitly approve two notes with compact JSON text:

```json
{"kind":"mass-rows-v1","rows":[{"name":"Lark","grams":8000},{"name":"Fern","grams":10000},{"name":"Gull","grams":12000}]}
{"kind":"mass-rule-v1","lower":{"grams":8000,"inclusive":false},"upper":{"grams":12000,"inclusive":false}}
```

Send a same-origin JSON POST to `/api/project-memory/filter-mass` with:
`{"selection":{"enabled":true,"projectId":"indigo","revision":"CURRENT","noteIds":["ROWS","RULE"]},"rowNoteId":"ROWS","ruleNoteId":"RULE"}`.
Replace the illustrative tokens with the persisted revision and note IDs the
save/list command returned. Label and excerpt fields still follow ordinary
note-saving rules. The HTTP result returns only the exact matching names
and the selected project revision. A valid empty set is `names:[]`; a stale
revision, unapproved or wrong selection, private request, or malformed typed
record is a refusal, never an empty successful answer.

The route is off by default and unavailable in the source preview. No UI
or automatic chat integration is proposed. The loopback request boundary
and existing body limit apply. A new, unpublished interaction owns the
temporary recall lease; the adapter checks it both before work and before
returning the exact result. The branch does not add storage, credentials,
worker dispatch, or cloud fallback.

`node --test experiments/saved-note-http.test.mjs experiments/saved-note-quality/*.test.mjs`
runs against a clean temporary location (no Git marker on any ancestor).
HTTP checks use the real disk store and server, with no native/outbound
transport; adapter tests exercise invalidation and final freshness.
This fixes the explicitly structured strict-range case only. It
does **not** claim general prose or earlier-chat rule reasoning.

## Linux VM verification (Dec 8, 2026 IST)

The pre-implementation HTTP check failed on the missing enabled route.
Afterward, 14 focused checks passed. An independent one-line comparator
mutation intentionally included Lark and failed the real HTTP assertion.
With the option off, the full suite exited 0 (1,278 final Node tests;
zero failures and skips), and the source-app startup/shutdown smoke passed.
No native model inference or Windows executable was tested in this run.
