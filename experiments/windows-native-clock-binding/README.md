# Read-only Windows interrupt clock binding (diagnostic only)

Build source `win-interrupt-clock.cpp` with the four official Node.js v24.22.3
Node-API headers from the tagged src directory. Each binary exports N-API module
registration, dynamically resolves four fixed N-API symbols on the current
trusted Node process and two optional fixed comparator APIs on Kernel32, and runs no process,
opens no file, and invokes no power control. Optional comparator APIs can refuse on a host. Never substitute the wall clock
or an awake-only clock for the required suspend-inclusive source.

- `readSuspendTicks()`: GetTickCount64, scaled to unsigned bigint 100 ns units;
  directly linked; suspend-inclusive by Microsoft documentation, with only millisecond-based
  hardware/system resolution (~10–16 ms typical).
- `readBiasedPreciseTicks()`: QueryInterruptTimePrecise, a separate diagnostic
  precise biased value in bigint 100 ns units.
- `readAwakeTicks()`: QueryUnbiasedInterruptTimePrecise, a separate diagnostic
  value that explicitly excludes sleep and hibernation. Do not use for expiry.

The opt-in test lease callback is `windowsInterruptTicks: addon.readSuspendTicks`
with the prior experimental `requireNativeClock: true`. This is not natively
wired to the app or automatic by platform. Do not add it to the release bundle
without supply-chain pinning, verified runtime loading, and genuine suspend
qualification.

Cross-build using the local llvm-mingw C++ compiler for x86_64 / aarch64:
```
<arch>-w64-mingw32-clang++ -shared -static -std=c++20 -Wall -Wextra -Werror \
  -D_WIN32_WINNT=0x0A00 -DNAPI_VERSION=8 -Iinclude win-interrupt-clock.cpp \
  -o win-interrupt-clock.node
```

Next verification: on ordinary Windows host install/call the *matching* stock
Node architecture, place the pinned addon next to `check-native-clock.mjs`, and
run that fixed script. This only checks that values advance in ordinary
operation. To qualify suspend, keep the exact same process and lease across an
OS-confirmed real suspend long enough to exceed a short deadline. On wake,
positive release/dispatch must remain blocked, and the suspend clock advance
must account for the real interval that the awake-only comparator excludes.
Don't substitute an ordinary JS/native sleep for system suspend. No test has
automatically changed power state.

Sources: [Microsoft Interrupt Time overview](https://learn.microsoft.com/en-us/windows/win32/sysinfo/interrupt-time),
[QueryInterruptTimePrecise](https://learn.microsoft.com/en-us/windows/win32/api/realtimeapiset/nf-realtimeapiset-queryinterrupttimeprecise),
[QueryUnbiasedInterruptTimePrecise](https://learn.microsoft.com/en-us/windows/win32/api/realtimeapiset/nf-realtimeapiset-queryunbiasedinterrupttimeprecise),
[Node-API](https://nodejs.org/api/n-api.html),
[Node.js pinned headers](https://github.com/nodejs/node/tree/v24.22.3/src).
