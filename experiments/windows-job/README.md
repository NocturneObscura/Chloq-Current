# Experimental Windows owned-process probe

Runs only copies of itself; it never launches a model or CHLOQ. The job is
non-inheritable and attached at process creation using the documented
`PROC_THREAD_ATTRIBUTE_JOB_LIST` attribute. The test verifies cancellation
before the initial thread resumes, cleanup of the running child and descendant,
a second independent attempt, and survival of an unrelated process. It checks
exit on retained handles rather than signalling discovered process IDs.

This is not a production adapter, executable packaging, or support for Windows
inference. Even a pass does not prove supervisor-parent death, startup timeout
integration, Windows resume accounting, or physical hardware qualification.

[Ownership review and next Windows test](OWNERSHIP_REVIEW.md)
