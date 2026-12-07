# Windows process ownership: next test and integration gate

This is a design review, not Windows test evidence. The current
`job_probe.cpp` is unchanged. Its queued run checks a successful
create-and-assign followed by explicit handle close; it does not test
the job owner dying or an interrupted launch.

## What the Win32 contract covers

- [UpdateProcThreadAttribute](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
  documents assigning a process to the ordered list of jobs at creation.
  It does not document what rollback occurs if the caller dies before
  `CreateProcessW` returns. A successful call plus immediate
  `IsProcessInJob` proves ownership for that returned process, not for
  every interrupted call.
- [Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects)
  documents child inheritance and termination of associated processes
  when the last kill-on-close job handle closes. Keep the controlling
  handle non-inheritable. Observers must retain process handles, not
  duplicate the job handle or rediscover a process by name.
- [WaitForSingleObject](https://learn.microsoft.com/en-us/windows/win32/api/synchapi/nf-synchapi-waitforsingleobject)
  says modern Windows timed waits do not include time in low-power states.
  For CHLOQ's suspend-inclusive deadline, measure elapsed time separately
  ([Windows interrupt time](https://learn.microsoft.com/en-us/windows/win32/sysinfo/interrupt-time)),
  recheck it after a wait, and never treat waking up as a fresh budget.

## Smallest next process-only test

Use an outer test harness, a separate job owner, and inert copies of the
fixture. The outer harness keeps only process observation handles and a
canary outside the tested job. Force the job owner to exit after it has
returned from process creation and confirmed membership but before resume;
the suspended child's ready marker must remain unset. Repeat after the
running child confirms its descendant is live; both must exit. In both
cases require the unrelated canary to remain alive and a fresh independent
attempt to work. A forced owner exit before and after a *returned* call
does not test owner death inside the OS call. A never-issued or unavailable
observation handle is an inconclusive result, not proof that no child exists.

## Integration direction to test, not enable

If relying on interruption rollback would be necessary, keep the
not-yet-owned process an inert trusted bootstrap. Start it with no model
or runtime arguments and no authority to start inference. Send one
bounded start instruction on a private inherited pipe only after the exact
bootstrap handle is confirmed in the intended non-breakaway job. On
assignment failure, controller disconnect, invalid instruction, or
deadline, do not start the worker; use a bounded bootstrap exit and report
it separately. The controller owns the last job handle; inherited handles
are limited to the pipe endpoint and must not keep the controller or job
alive. Prove worker membership, owner death, timeout, Stop, cleanup and
retry with native Windows tests before allowing an inference path. The
pre-assignment bootstrap is not itself proof of zero orphan processes;
the design goal is zero unowned model execution and a bounded inert
bootstrap lifetime.

Run the process tests on the Windows runner, then validate sleep/resume and
cleanup on consumer Windows. Do not infer those results from Linux or
from the Windows source-app smoke.
