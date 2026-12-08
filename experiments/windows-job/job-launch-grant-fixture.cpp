#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <bcrypt.h>
#include <array>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
struct Handle {
  HANDLE ptr = nullptr;
  explicit Handle(HANDLE h = nullptr) : ptr(h) {}
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
  ~Handle() { reset(); }
  void reset() { if (ptr) CloseHandle(ptr); ptr = nullptr; }
};

void require(bool ok, const char* message) {
  if (!ok) throw std::runtime_error(std::string(message) + " (Win32 " +
                                    std::to_string(GetLastError()) + ")");
}
std::wstring executable() {
  std::array<wchar_t, 32768> path{};
  auto n = GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size()));
  require(n > 0 && n < path.size(), "self pathname");
  return std::wstring(path.data(), n);
}
struct Attributes {
  std::vector<BYTE> bytes;
  LPPROC_THREAD_ATTRIBUTE_LIST list = nullptr;
  Attributes() {
    SIZE_T n = 0;
    InitializeProcThreadAttributeList(nullptr, 1, 0, &n);
    require(n > 0, "size launch attributes");
    bytes.resize(n);
    auto out = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(bytes.data());
    require(InitializeProcThreadAttributeList(out, 1, 0, &n) != 0, "initialize launch attributes");
    list = out;
  }
  ~Attributes() { if (list) DeleteProcThreadAttributeList(list); }
};

PROCESS_INFORMATION launch(const std::wstring& args, HANDLE job = nullptr, HANDLE pipe = nullptr) {
  require(!(job && pipe), "only one launch capability");
  const auto exe = executable();
  auto command = L"\"" + exe + L"\" " + args;
  PROCESS_INFORMATION out{};
  if (job || pipe) {
    Attributes attrs;
    auto handle = job ? job : pipe;
    require(UpdateProcThreadAttribute(attrs.list, 0,
                                      job ? PROC_THREAD_ATTRIBUTE_JOB_LIST : PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
                                      &handle, sizeof(handle), nullptr, nullptr) != 0,
            "set explicit launch capability");
    STARTUPINFOEXW info{};
    info.StartupInfo.cb = sizeof(info);
    info.lpAttributeList = attrs.list;
    require(CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, pipe != nullptr,
                           EXTENDED_STARTUPINFO_PRESENT | (job ? CREATE_SUSPENDED : 0), nullptr,
                           nullptr, &info.StartupInfo, &out) != 0, "create suspended owned process");
  } else {
    STARTUPINFOW info{};
    info.cb = sizeof(info);
    require(CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, FALSE,
                           0, nullptr, nullptr, &info, &out) != 0, "create observed process");
  }
  return out;
}
std::wstring fixture_event(unsigned ordinal) {
  return L"Local\\CHLOQ_probe_" + std::to_wstring(GetCurrentProcessId()) +
         L"_" + std::to_wstring(GetTickCount64()) + L"_" + std::to_wstring(ordinal);
}
struct Observed {
  DWORD pid;
  FILETIME birth;
};
struct Receipt { Observed child, descendant; };
static_assert(sizeof(Receipt) == 24);
Observed describe(HANDLE process) {
  Observed out{};
  out.pid = GetProcessId(process);
  FILETIME exit{}, kernel{}, user{};
  require(out.pid != 0 && GetProcessTimes(process, &out.birth, &exit, &kernel, &user),
          "read exact process identity");
  return out;
}
DWORD active_processes(HANDLE job) {
  JOBOBJECT_BASIC_ACCOUNTING_INFORMATION accounting{};
  require(QueryInformationJobObject(job, JobObjectBasicAccountingInformation,
                                    &accounting, sizeof(accounting), nullptr) != 0,
          "query full job accounting");
  return accounting.ActiveProcesses;
}

const char* await_lifetime_command(HANDLE lifetime) {
  const ULONGLONG start = GetTickCount64();
  while (GetTickCount64() - start < 8000) {
    DWORD available = 0;
    if (!PeekNamedPipe(lifetime, nullptr, 0, nullptr, &available, nullptr)) {
      const DWORD error = GetLastError();
      if (error == ERROR_BROKEN_PIPE || error == ERROR_PIPE_NOT_CONNECTED ||
          error == ERROR_NO_DATA)
        return "eof";
      throw std::runtime_error("lifetime pipe observation failed (Win32 " +
                               std::to_string(error) + ")");
    }
    if (available != 0) {
      // The helper is the only reader. Read only a byte already reported present.
      char command = '\0';
      DWORD read = 0;
      require(available == 1 && ReadFile(lifetime, &command, 1, &read, nullptr) &&
              read == 1 && command == 'S', "expected one lifetime stop byte");
      return "stop";
    }
    Sleep(10);
  }
  throw std::runtime_error("lifetime signal timed out");
}

// Inert lease mode only. Each prepared receipt contains a fresh random
// challenge, scoped to this helper and its exclusive pipe. It is not a credential.
std::string launch_nonce() {
  std::array<UCHAR,16> random{};
  require(BCryptGenRandom(nullptr, random.data(), static_cast<ULONG>(random.size()),
                         BCRYPT_USE_SYSTEM_PREFERRED_RNG) == 0, "fixture grant challenge unavailable");
  std::string nonce;
  nonce.reserve(32);
  for (auto byte : random) {
    nonce += "0123456789abcdef"[byte >> 4U];
    nonce += "0123456789abcdef"[byte & 15U];
  }
  return nonce;
}

// Empty challenge is the post-publication Stop stage. Only exact G+challenge
// (33 bytes, no delimiter) grants resume. S/EOF/invalid/timeout never grant.
const char* await_lease_command(HANDLE pipe, const std::string& nonce) {
  const bool awaiting_grant = !nonce.empty();
  const std::string expected = "G" + nonce;
  const ULONGLONG start = GetTickCount64();
  const ULONGLONG limit = awaiting_grant ? 4000 : 8000;
  std::string buffered;
  buffered.reserve(33);
  while (GetTickCount64() - start < limit) {
    DWORD available = 0;
    if (!PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr)) {
      const DWORD error = GetLastError();
      if (error == ERROR_BROKEN_PIPE || error == ERROR_PIPE_NOT_CONNECTED || error == ERROR_NO_DATA)
        return buffered.empty() ? "eof" : "invalid";
      return "transport";
    }
    if (available) {
      std::array<char,33> chunk{};
      DWORD read = 0;
      const auto max_length = awaiting_grant ? expected.size() : 1;
      if (available > max_length - buffered.size() ||
          !ReadFile(pipe, chunk.data(), available, &read, nullptr) || read == 0)
        return "invalid";
      buffered.append(chunk.data(), read);
      if (GetTickCount64() - start >= limit) return "timeout";
      if (buffered == "S") return "stop";
      if (!awaiting_grant || expected.compare(0, buffered.size(), buffered) != 0) return "invalid";
      if (buffered.size() == expected.size()) return "grant";
    }
    Sleep(10);
  }
  return "timeout";
}

struct FramedFixture {
  std::string lease;
  std::string hash;
  Observed child{};
};
std::string exact_fixture_sha256(HANDLE file) {
  LARGE_INTEGER size{};
  require(GetFileSizeEx(file, &size) && size.QuadPart > 0 && size.QuadPart <= 2 * 1024 * 1024,
          "read bounded inert fixture image");
  std::vector<UCHAR> data(static_cast<size_t>(size.QuadPart));
  DWORD read = 0;
  require(ReadFile(file, data.data(), static_cast<DWORD>(data.size()), &read, nullptr) &&
          read == data.size(), "read exact fixture image");
  BCRYPT_ALG_HANDLE alg = nullptr;
  require(BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) == 0,
          "open SHA-256 provider");
  std::array<UCHAR, 32> digest{};
  const auto hashed = BCryptHash(alg, nullptr, 0, data.data(),
    static_cast<ULONG>(data.size()), digest.data(), static_cast<ULONG>(digest.size()));
  const auto closed = BCryptCloseAlgorithmProvider(alg, 0);
  require(hashed == 0 && closed == 0, "hash inert fixture image");
  std::string hex;
  for (UCHAR byte : digest) {
    hex += "0123456789abcdef"[byte >> 4U];
    hex += "0123456789abcdef"[byte & 15U];
  }
  return hex;
}
std::string safe_lease(const std::wstring& raw) {
  require(raw.size() == 36, "require fixture UUID");
  std::string out;
  for (size_t i = 0; i < raw.size(); ++i) {
    const wchar_t c = raw[i];
    const bool sep = i == 8 || i == 13 || i == 18 || i == 23;
    require(sep ? c == L'-' : ((c >= L'0' && c <= L'9') || (c >= L'a' && c <= L'f')),
            "invalid fixture UUID");
    out += static_cast<char>(c);
  }
  return out;
}
void framed_identity(std::ostream& stream, const char* event, const FramedFixture& frame) {
  const ULONGLONG ticks = (static_cast<ULONGLONG>(frame.child.birth.dwHighDateTime) << 32U)
                           | frame.child.birth.dwLowDateTime;
  stream << "{\"event\":\"" << event << "\",\"lease\":\"" << frame.lease
         << "\",\"pid\":" << frame.child.pid << ",\"creationTicks\":\"" << ticks << "\"";
}
const char* check_case(HANDLE unrelated, bool resume, unsigned ordinal,
                HANDLE report = nullptr, const std::wstring& provided_event = L"",
                HANDLE lifetime = nullptr, bool pre_ready = false, FramedFixture* frame = nullptr,
                bool explicit_lease = false) {
  require(!explicit_lease || (lifetime && frame && resume && !pre_ready && !report),
          "invalid explicit inert lease mode");
  require(!pre_ready || (lifetime && !resume), "pre-ready applies only to suspended lifetime probe");
  require(!(report && lifetime), "only one diagnostic protocol");
  Handle job(CreateJobObjectW(nullptr, nullptr));
  require(job.ptr != nullptr, "create job");
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limit{};
  limit.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  require(SetInformationJobObject(job.ptr, JobObjectExtendedLimitInformation, &limit, sizeof(limit)) != 0,
          "enable close-to-kill policy");

  const auto event_name = report ? provided_event : fixture_event(ordinal);
  Handle ready(report ? OpenEventW(SYNCHRONIZE, FALSE, event_name.c_str())
                      : CreateEventW(nullptr, TRUE, FALSE, event_name.c_str()));
  require(ready.ptr != nullptr && (report || GetLastError() != ERROR_ALREADY_EXISTS),
          "open unique fixture event");
  auto pi = launch(L"--tree " + event_name, job.ptr);
  Handle process(pi.hProcess), thread(pi.hThread), grandchild;
  BOOL member = FALSE;
  require(IsProcessInJob(process.ptr, job.ptr, &member) && member, "child is owned before resume");
  const auto attest_fixture = [&] {
    const auto own = executable();
    std::array<wchar_t, 32768> child_image{};
    DWORD n = static_cast<DWORD>(child_image.size());
    require(QueryFullProcessImageNameW(process.ptr, 0, child_image.data(), &n) != 0 &&
      CompareStringOrdinal(own.data(), static_cast<int>(own.size()), child_image.data(),
                           static_cast<int>(n), TRUE) == CSTR_EQUAL, "verify exact child image path");
    return describe(process.ptr);
  };
  const char* reason = nullptr;
  if (explicit_lease) {
    require(WaitForSingleObject(process.ptr, 0) == WAIT_TIMEOUT &&
            WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT &&
            active_processes(job.ptr) == 1, "fixture is not owned and suspended");
    frame->child = attest_fixture();
    const auto nonce = launch_nonce();
    framed_identity(std::cout, "prepared", *frame);
    std::cout << ",\"imageSha256\":\"" << frame->hash
              << "\",\"originalHandle\":true,\"jobMember\":true,\"suspended\":true"
              << ",\"grantNonce\":\"" << nonce << "\"}\n" << std::flush;
    require(static_cast<bool>(std::cout), "deliver prepared receipt");
    reason = await_lease_command(lifetime, nonce);
    resume = std::string(reason) == "grant";
  }
  if (resume) {
    require(ResumeThread(thread.ptr) == 1, "resume owned child");
    require(WaitForSingleObject(ready.ptr, 5000) == WAIT_OBJECT_0, "child reached descendant-ready point");
    // The observer keeps the descendant handle, not a PID-based kill target.
    struct JobPids { DWORD assigned; DWORD count; ULONG_PTR ids[4]; } pids{};
    require(QueryInformationJobObject(job.ptr, JobObjectBasicProcessIdList, &pids, sizeof(pids), nullptr),
            "query job member identities");
    if (pids.assigned != 2 || pids.count != 2)
      throw std::runtime_error("unexpected job counts assigned=" + std::to_string(pids.assigned) +
                               " listed=" + std::to_string(pids.count) +
                               " active=" + std::to_string(active_processes(job.ptr)));
    require((pids.ids[0] == pi.dwProcessId) != (pids.ids[1] == pi.dwProcessId),
            "original child appears exactly once in job membership");
    const auto descendant = pids.ids[0] == pi.dwProcessId ? pids.ids[1] : pids.ids[0];
    require(descendant && descendant != pi.dwProcessId, "identify the descendant");
    grandchild.ptr = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE,
                                 static_cast<DWORD>(descendant));
    member = FALSE;
    require(grandchild.ptr && IsProcessInJob(grandchild.ptr, job.ptr, &member) && member,
            "retain exact descendant observation handle");
  }
  if (lifetime) {
    const DWORD expected = resume ? 2U : 1U;
    require(WaitForSingleObject(process.ptr, 0) == WAIT_TIMEOUT &&
            (!grandchild.ptr || WaitForSingleObject(grandchild.ptr, 0) == WAIT_TIMEOUT) &&
            active_processes(job.ptr) == expected, "job processes must be live at ready");
    const auto phase = pre_ready ? "pre-ready" : (resume ? "running" : "suspended");
    // At this barrier the exact owned child exists and remains suspended.
    // This mode never emits a READY record, even if controller EOF is delayed.
    const auto event = pre_ready ? "pre-ready-barrier" : "ready";
    if (explicit_lease) {
      if (resume) {
        const auto current = attest_fixture();
        member = FALSE;
        require(IsProcessInJob(process.ptr, job.ptr, &member) && member &&
                current.pid == frame->child.pid && CompareFileTime(&current.birth, &frame->child.birth) == 0,
                "published fixture no longer matches prepared original");
        framed_identity(std::cout, "published", *frame);
        std::cout << ",\"fixtureReady\":true}\n" << std::flush;
        require(static_cast<bool>(std::cout), "deliver published receipt");
        reason = await_lease_command(lifetime, {});
      }
    } else {
      if (frame) {
        frame->child = attest_fixture();
        framed_identity(std::cout, "owned", *frame);
        std::cout << ",\"imageSha256\":\"" << frame->hash
                  << "\",\"originalHandle\":true,\"jobMember\":true}\n" << std::flush;
      } else {
        std::cout << "{\"event\":\"" << event << "\",\"phase\":\"" << phase << "\",\"active\":"
                  << expected << "}\n" << std::flush;
      }
      require(static_cast<bool>(std::cout), "deliver lifetime receipt");
      reason = await_lifetime_command(lifetime);
    }
    require(!pre_ready || std::string(reason) == "eof", "pre-ready trial requires controller EOF");
    require(TerminateJobObject(job.ptr, 0xC10B) != 0, "terminate exact owned job");
    const ULONGLONG start = GetTickCount64();
    for (;;) {
      const DWORD child = WaitForSingleObject(process.ptr, 0);
      const DWORD descendant = grandchild.ptr ? WaitForSingleObject(grandchild.ptr, 0)
                                              : WAIT_OBJECT_0;
      require((child == WAIT_TIMEOUT || child == WAIT_OBJECT_0) &&
              (descendant == WAIT_TIMEOUT || descendant == WAIT_OBJECT_0),
              "observe retained process handles during cleanup");
      if (child == WAIT_OBJECT_0 && descendant == WAIT_OBJECT_0 &&
          active_processes(job.ptr) == 0)
        break;
      require(GetTickCount64() - start < 5000, "job did not reach verified quiescence");
      Sleep(10);
    }
    if (!resume)
      require(WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT, "suspended child unexpectedly ran");
    require(WaitForSingleObject(unrelated, 0) == WAIT_TIMEOUT, "unrelated canary must stay alive");
    return reason;
  }
  if (report) {
    const Receipt receipt{describe(process.ptr), grandchild.ptr ? describe(grandchild.ptr) : Observed{}};
    DWORD written = 0;
    require(WriteFile(report, &receipt, sizeof(receipt), &written, nullptr) &&
            written == sizeof(receipt), "report only the owned process identities");
    // Do not release the job voluntarily while the outer observer is testing.
    Sleep(30000);
    throw std::runtime_error("observer did not stop the controller");
  }
  job.reset();
  require(WaitForSingleObject(process.ptr, 5000) == WAIT_OBJECT_0, "owned child did not exit");
  if (grandchild.ptr)
    require(WaitForSingleObject(grandchild.ptr, 5000) == WAIT_OBJECT_0, "owned descendant did not exit");
  if (!resume)
    require(WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT, "suspended child unexpectedly ran");
  require(WaitForSingleObject(unrelated, 0) == WAIT_TIMEOUT, "unrelated canary must stay alive");
  return nullptr;
}

void open_observation(Handle& output, const Observed& expected) {
  require(expected.pid != 0, "receipt must identify a process");
  output.ptr = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, expected.pid);
  require(output.ptr != nullptr, "retain observation handle");
  const auto actual = describe(output.ptr);
  require(actual.pid == expected.pid && CompareFileTime(&actual.birth, &expected.birth) == 0 &&
          WaitForSingleObject(output.ptr, 0) == WAIT_TIMEOUT, "observe the same live process");
}

void controller_death(HANDLE unrelated, bool resume, unsigned ordinal) {
  const auto name = fixture_event(ordinal);
  Handle ready(CreateEventW(nullptr, TRUE, FALSE, name.c_str()));
  require(ready.ptr && GetLastError() != ERROR_ALREADY_EXISTS, "create private observation event");
  SECURITY_ATTRIBUTES inheritable{sizeof(SECURITY_ATTRIBUTES), nullptr, TRUE};
  Handle reader, writer;
  require(CreatePipe(&reader.ptr, &writer.ptr, &inheritable, 0) &&
          SetHandleInformation(reader.ptr, HANDLE_FLAG_INHERIT, 0), "create one-way report pipe");
  auto info = launch(L"--owner-controller " + std::to_wstring(reinterpret_cast<UINT_PTR>(writer.ptr)) +
                     L" " + (resume ? L"running" : L"suspended") + L" " + name,
                     nullptr, writer.ptr);
  Handle owner(info.hProcess), ownerThread(info.hThread);
  writer.reset();
  constexpr UINT forced = 0xC10A;
  try {
    DWORD available = 0;
    const auto start = GetTickCount64();
    do {
      require(WaitForSingleObject(owner.ptr, 0) == WAIT_TIMEOUT &&
              GetTickCount64() - start < 5000, "controller must publish within budget");
      require(PeekNamedPipe(reader.ptr, nullptr, 0, nullptr, &available, nullptr), "poll report pipe");
      if (available < sizeof(Receipt)) Sleep(10);
    } while (available < sizeof(Receipt));
    Receipt receipt{};
    DWORD read = 0;
    require(available == sizeof(receipt) &&
            ReadFile(reader.ptr, &receipt, sizeof(receipt), &read, nullptr) &&
            read == sizeof(receipt), "read fixed ownership report");
    Handle child, descendant;
    require(receipt.child.pid != info.dwProcessId, "controller must not be the job child");
    open_observation(child, receipt.child);
    if (resume) {
      require(receipt.descendant.pid != info.dwProcessId &&
              receipt.descendant.pid != receipt.child.pid &&
              WaitForSingleObject(ready.ptr, 0) == WAIT_OBJECT_0, "running descendant was ready");
      open_observation(descendant, receipt.descendant);
    } else {
      require(receipt.descendant.pid == 0 && WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT,
              "suspended child did not run before controller death");
    }
    require(TerminateProcess(owner.ptr, forced) &&
            WaitForSingleObject(owner.ptr, 5000) == WAIT_OBJECT_0, "force exact controller exit");
    DWORD exit_code = 0;
    require(GetExitCodeProcess(owner.ptr, &exit_code) && exit_code == forced, "verify forced exit");
    require(WaitForSingleObject(child.ptr, 5000) == WAIT_OBJECT_0, "child survives controller death");
    if (resume)
      require(WaitForSingleObject(descendant.ptr, 5000) == WAIT_OBJECT_0,
              "descendant survives controller death");
    else
      require(WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT, "suspended child ran after death");
    require(WaitForSingleObject(unrelated, 0) == WAIT_TIMEOUT, "unrelated canary must stay alive");
  } catch (...) {
    if (WaitForSingleObject(owner.ptr, 0) == WAIT_TIMEOUT) {
      TerminateProcess(owner.ptr, forced);
      WaitForSingleObject(owner.ptr, 5000);
    }
    throw;
  }
}
} // namespace

int wmain(int argc, wchar_t** argv) {
  try {
    if (argc == 2 && std::wstring(argv[1]) == L"--idle") { Sleep(45000); return 0; }
    if (argc == 3 && std::wstring(argv[1]) == L"--tree") {
      Handle ready(OpenEventW(EVENT_MODIFY_STATE, FALSE, argv[2]));
      require(ready.ptr != nullptr, "open child-ready event");
      const auto leaf = launch(L"--idle");
      Handle process(leaf.hProcess), thread(leaf.hThread);
      require(SetEvent(ready.ptr) != 0, "signal descendant-ready");
      Sleep(45000);
      return 0;
    }
    if (argc == 5 && std::wstring(argv[1]) == L"--owner-controller") {
      std::size_t used = 0;
      const std::wstring raw = argv[2], mode = argv[3], event = argv[4];
      const auto value = std::stoull(raw, &used);
      const std::wstring prefix = L"Local\\CHLOQ_probe_";
      require(used == raw.size() && value != 0 && value == static_cast<UINT_PTR>(value) &&
              (mode == L"running" || mode == L"suspended") &&
              event.compare(0, prefix.size(), prefix) == 0 &&
              event.find_first_not_of(L"0123456789_", prefix.size()) == std::wstring::npos,
              "validate inert controller arguments");
      Handle report(reinterpret_cast<HANDLE>(static_cast<UINT_PTR>(value)));
      require(GetFileType(report.ptr) == FILE_TYPE_PIPE, "require inherited report pipe");
      check_case(nullptr, mode == L"running", 0, report.ptr, event);
      return 1;
    }
    const bool explicit_lease = argc == 3 && std::wstring(argv[1]) == L"--explicit-lease-fixture";
    if (explicit_lease || (argc == 3 && std::wstring(argv[1]) == L"--supervised-fixture")) {
      const auto lease = safe_lease(argv[2]);
      Handle image(CreateFileW(executable().c_str(), GENERIC_READ, FILE_SHARE_READ,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
      require(image.ptr && image.ptr != INVALID_HANDLE_VALUE, "hold exact fixture image");
      FramedFixture frame{lease, exact_fixture_sha256(image.ptr), {}};
      const HANDLE lifetime = GetStdHandle(STD_INPUT_HANDLE);
      require(lifetime && lifetime != INVALID_HANDLE_VALUE && GetFileType(lifetime) == FILE_TYPE_PIPE &&
              SetHandleInformation(lifetime, HANDLE_FLAG_INHERIT, 0),
              "require a non-inheritable stdin lifetime pipe");
      const auto unrelated = launch(L"--idle");
      Handle canary(unrelated.hProcess), canary_thread(unrelated.hThread);
      const char* reason = nullptr;
      try {
        reason = check_case(canary.ptr, true, 1, nullptr, L"", lifetime, false, &frame, explicit_lease);
        require(explicit_lease || std::string(reason) == "stop", "require explicit supervised Stop");
      } catch (...) {
        TerminateProcess(canary.ptr, 90);
        WaitForSingleObject(canary.ptr, 5000);
        throw;
      }
      require(TerminateProcess(canary.ptr, 0) &&
              WaitForSingleObject(canary.ptr, 5000) == WAIT_OBJECT_0, "clean up exact canary");
      framed_identity(std::cout, "drained", frame);
      std::cout << ",\"originalHandleSignaled\":true,\"activeProcesses\":0";
      if (explicit_lease) std::cout << ",\"reason\":\"" << reason << "\"";
      std::cout << "}\n" << std::flush;
      require(static_cast<bool>(std::cout), "deliver owned fixture cleanup");
      return 0;
    }
    if (argc == 3 && std::wstring(argv[1]) == L"--node-lifetime") {
      const std::wstring mode = argv[2];
      const bool pre_ready = mode == L"pre-ready";
      require(pre_ready || mode == L"suspended" || mode == L"running", "invalid lifetime phase");
      const HANDLE lifetime = GetStdHandle(STD_INPUT_HANDLE);
      require(lifetime && lifetime != INVALID_HANDLE_VALUE && GetFileType(lifetime) == FILE_TYPE_PIPE &&
              SetHandleInformation(lifetime, HANDLE_FLAG_INHERIT, 0),
              "require a non-inheritable stdin lifetime pipe");
      const auto unrelated = launch(L"--idle");
      Handle canary(unrelated.hProcess), canaryThread(unrelated.hThread);
      const bool resume = mode == L"running";
      const char* reason = nullptr;
      try {
        reason = check_case(canary.ptr, resume, 1, nullptr, L"", lifetime, pre_ready);
      } catch (...) {
        TerminateProcess(canary.ptr, 90);
        WaitForSingleObject(canary.ptr, 5000);
        throw;
      }
      require(TerminateProcess(canary.ptr, 0) &&
              WaitForSingleObject(canary.ptr, 5000) == WAIT_OBJECT_0, "clean up exact canary");
      std::cout << "{\"event\":\"clean\",\"phase\":\"" << (pre_ready ? "pre-ready" : (resume ? "running" : "suspended"))
                << "\",\"reason\":\"" << reason << "\",\"active\":0,\"canary\":true";
      if (pre_ready) std::cout << ",\"originalSignaled\":true";
      std::cout << "}\n" << std::flush;
      require(static_cast<bool>(std::cout), "deliver clean receipt");
      return 0;
    }
    const bool owner_death = argc == 2 && std::wstring(argv[1]) == L"--owner-death";
    require(argc == 1 || owner_death, "unexpected arguments");
    const auto unrelated = launch(L"--idle");
    Handle canary(unrelated.hProcess), canaryThread(unrelated.hThread);
    try {
      if (owner_death) {
        controller_death(canary.ptr, false, 1);
        controller_death(canary.ptr, true, 2);
        check_case(canary.ptr, true, 3);
      } else {
        check_case(canary.ptr, false, 1);
        check_case(canary.ptr, true, 2);
        check_case(canary.ptr, true, 3);
      }
    } catch (...) {
      TerminateProcess(canary.ptr, 90);
      WaitForSingleObject(canary.ptr, 5000);
      throw;
    }
    require(TerminateProcess(canary.ptr, 0) &&
            WaitForSingleObject(canary.ptr, 5000) == WAIT_OBJECT_0, "clean up exact canary");
    if (owner_death) {
      std::cout << "{\"controller_death_before_resume\":\"passed\","
                   "\"controller_death_running_tree\":\"passed\","
                   "\"retry\":\"passed\",\"unrelated_canary\":\"passed\"}\n";
      return 0;
    }
    std::cout << "{\"before_resume\":\"passed\",\"tree_cleanup\":\"passed\","
                 "\"retry\":\"passed\",\"unrelated_canary\":\"passed\"}\n";
    return 0;
  } catch (const std::exception& e) {
    std::cerr << e.what() << "\n";
    return 1;
  }
}
