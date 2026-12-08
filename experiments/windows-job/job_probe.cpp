#define WIN32_LEAN_AND_MEAN
#include <windows.h>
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
void check_case(HANDLE unrelated, bool resume, unsigned ordinal,
                HANDLE report = nullptr, const std::wstring& provided_event = L"") {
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
  if (resume) {
    require(ResumeThread(thread.ptr) == 1, "resume owned child");
    require(WaitForSingleObject(ready.ptr, 5000) == WAIT_OBJECT_0, "child reached descendant-ready point");
    // The observer keeps the descendant handle, not a PID-based kill target.
    struct JobPids { DWORD assigned; DWORD count; ULONG_PTR ids[4]; } pids{};
    require(QueryInformationJobObject(job.ptr, JobObjectBasicProcessIdList, &pids, sizeof(pids), nullptr) &&
            pids.assigned == 2 && pids.count == 2, "job lists exactly child and descendant");
    const auto descendant = pids.ids[0] == pi.dwProcessId ? pids.ids[1] : pids.ids[0];
    require(descendant && descendant != pi.dwProcessId, "identify the descendant");
    grandchild.ptr = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE,
                                 static_cast<DWORD>(descendant));
    member = FALSE;
    require(grandchild.ptr && IsProcessInJob(grandchild.ptr, job.ptr, &member) && member,
            "retain exact descendant observation handle");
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
