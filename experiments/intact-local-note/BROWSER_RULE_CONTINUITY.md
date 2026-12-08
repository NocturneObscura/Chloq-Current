# Browser readiness: an earlier rule must survive a note revision

Status at this code checkpoint: the candidate HTTP contract is verified with synthetic model output. Browser continuity and native correctness are not verified.

## Separate failures

1. **Lost input in the ordinary browser.** The note panel clears its selection before mutating a selected project and when reloading a changed revision. A selection change intentionally clears prior conversation and cancels active work. Selecting the revised note does not recover earlier chat. This avoids carrying old note-derived content, citations, or approvals into a fresh scope. The HTTP contract test explicitly supplies the prior rule and cannot prove that the browser does.
2. **Wrong answer with the right input.** A model may receive the correct revision and the earlier rule and still include a crate exactly on an excluded boundary. Only exact answers from a qualified real runtime can close this part of the gate.

## Supported workflow to test separately

Save the durable rule as a short, separately approved local project note, not as an implicitly retained chat message. Save the evidence as a second note; revise just that note. Reselect both approved notes from the new project revision before answering. Use equal note and source-excerpt text in the synthetic fixture to avoid duplicating evidence and respect the combined 1,024-byte reference budget. Confirm the stale note is not supplied. This is an available input workflow, not verified native answer correctness or proof of chat-rule carryover.

## Smallest follow-up to evaluate

Keep the existing cancel and reset. If durable rules need to be easier to reuse, let users explicitly save or restate a rule and use it with the newly approved note. Never auto-replay previous answers, attachments, old note excerpts, or anything from private or cloud-enabled chat into the new scope. A browser acceptance run should edit the evidence through the normal note UI, verify both current selection IDs and the new revision, and check correct output on multiple boundary cases with real inference under 45 seconds. Test stale revision and clearing the project to verify the scope is revoked. Label the existing one-pass HTTP receipt separately.
