# Windows probe cross-build (Linux only)

Dec 8, 2026 (IST). Cross-built the exact inert process fixture from
queued Windows run 47899701764, revision
`a362f192d6ebce1495add944e895ba28e9464a5e`.
Source Git blob `5648fdb2e71d6e95f3c87be433d376600003a3c8`;
source SHA-256
`870e421c552c5f3d3659a98b629a753c9623d8bb24eb58ef2dffab048ff98af2`.

Toolchain: [LLVM-MinGW 20261202](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261202),
`llvm-mingw-20261202-ucrt-ubuntu-22.04-x86_64.tar.xz`,
verified against the release asset's SHA-256
`a6e2251b0e80035795726afe6b8f5be7c095826ff28434188ce18c4b82f0802b`.
Clang 23.1.7, x86_64-w64-windows-gnu. From the fixture directory:

```sh
x86_64-w64-mingw32-clang++ -std=c++17 -Wall -Wextra -Werror \
  -D_WIN32_WINNT=0x0A00 -DUNICODE -D_UNICODE -municode \
  -static -s -Wl,--no-insert-timestamp job_probe.cpp -o chloq-job-probe.exe
```

Two builds produced identical PE32+ x86-64 console binaries, SHA-256
`afe589c065b0a2c0f78783cd7e48e6dd422bc5170128c07ee4463c83fbb7112f`.
Import inspection confirmed the expected process, job, membership and wait
APIs. The static C++ link leaves system Windows CRT imports but does not
require the LLVM-MinGW C++/unwind DLLs. No binary or compiler is committed.

**This proves cross-compilation and linkage of the probe only.** It does not
substitute for the MSVC workflow or run Windows, observe child or descendant
exit, confirm owner-death cleanup, run native model inference, or build a
CHLOQ installer/executable. Native Windows release gates remain unchanged.
