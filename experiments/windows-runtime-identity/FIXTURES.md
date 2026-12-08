# Windows runtime identity fixtures

These tests are prerequisites, not a supported Windows runtime or inference implementation. The only launched image is a fixed inert fixture; verify no arbitrary command, external network, production credential, or model is accepted. This work never changes platform support flags.

- Keep the original process handle retained from creation. Verify the creation time and identity by that handle; do not authenticate a new handle merely because a PID matches.
- Distinguish file identity (kernel file metadata and a retained handle) from content provenance (approved digest, reviewed source and installer). A matching command line or image pathname alone is insufficient.
- Read the complete IPv4 and IPv6 owner-PID listener tables. Require one exact listener at the bound port, IPv4 127.0.0.1, owned by the still-live original process. Reject stale handles, an alias, a foreign owner, an extra listener and failed or incomplete table reads. A response on loopback is not owner authentication.
- Treat the synthetic credential-file test as a filesystem safety check. Production must independently check the path root, identity, current-user ACL, contents/digest handling and original process ownership; never log bearer values.
- Do not release an owned runtime reservation until exact cleanup is verified. No result of these tests can substitute for a genuine CPU thermal observation, memory capacity, suspend-aware deadlines or a reviewed native inference build.

Win32 references: [owner-PID TCP tables](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getextendedtcptable), [exclusive address use](https://learn.microsoft.com/en-us/windows/win32/winsock/using-so-reuseaddr-and-so-exclusiveaddruse).
