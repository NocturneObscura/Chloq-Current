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

PROCESS_INFORMATION launch(const std::wstring& args, HANDLE job = nullptr) {
  const auto exe = executable();
  auto command = L"\"" + exe + L"\" " + args;
  PROCESS_INFORMATION out{};
  if (job) {
    Attributes attrs;
    require(UpdateProcThreadAttribute(attrs.list, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST,
                                     &job, sizeof(job), nullptr, nullptr) != 0,
            "attach job during process creation");
    STARTUPINFOEXW info{};
    info.StartupInfo.cb = sizeof(info);
    info.lpAttributeList = attrs.list;
    require(CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, FALSE,
                           EXTENDED_STARTUPINFO_PRESENT | CREATE_SUSPENDED, nullptr,
                           nullptr, &info.StartupInfo, &out) != 0, "create suspended owned process");
  } else {
    STARTUPINFOW info{};
    info.cb = sizeof(info);
    require(CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, FALSE,
                           0, nullptr, nullptr, &info, &out) != 0, "create observed process");
  }
  return out;
}
void check_case(HANDLE unrelated, bool resume, unsigned ordinal) {
  Handle job(CreateJobObjectW(nullptr, nullptr));
  require(job.ptr != nullptr, "create job");
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limit{};
  limit.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  require(SetInformationJobObject(job.ptr, JobObjectExtendedLimitInformation, &limit, sizeof(limit)) != 0,
          "enable close-to-kill policy");

  const auto event_name = L"Local\\CHLOQ_probe_" + std::to_wstring(GetCurrentProcessId()) +
                          L"_" + std::to_wstring(GetTickCount64()) + L"_" + std::to_wstring(ordinal);
  Handle ready(CreateEventW(nullptr, TRUE, FALSE, event_name.c_str()));
  require(ready.ptr != nullptr && GetLastError() != ERROR_ALREADY_EXISTS, "create unique fixture event");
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
  job.reset();
  require(WaitForSingleObject(process.ptr, 5000) == WAIT_OBJECT_0, "owned child did not exit");
  if (grandchild.ptr)
    require(WaitForSingleObject(grandchild.ptr, 5000) == WAIT_OBJECT_0, "owned descendant did not exit");
  if (!resume)
    require(WaitForSingleObject(ready.ptr, 0) == WAIT_TIMEOUT, "suspended child unexpectedly ran");
  require(WaitForSingleObject(unrelated, 0) == WAIT_TIMEOUT, "unrelated canary must stay alive");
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
    require(argc == 1, "unexpected arguments");
    const auto unrelated = launch(L"--idle");
    Handle canary(unrelated.hProcess), canaryThread(unrelated.hThread);
    try {
      check_case(canary.ptr, false, 1);
      check_case(canary.ptr, true, 2);
      check_case(canary.ptr, true, 3);
    } catch (...) {
      TerminateProcess(canary.ptr, 90);
      WaitForSingleObject(canary.ptr, 5000);
      throw;
    }
    require(TerminateProcess(canary.ptr, 0) &&
            WaitForSingleObject(canary.ptr, 5000) == WAIT_OBJECT_0, "clean up exact canary");
    std::cout << "{\"before_resume\":\"passed\",\"tree_cleanup\":\"passed\","
                 "\"retry\":\"passed\",\"unrelated_canary\":\"passed\"}\n";
    return 0;
  } catch (const std::exception& e) {
    std::cerr << e.what() << "\n";
    return 1;
  }
}
