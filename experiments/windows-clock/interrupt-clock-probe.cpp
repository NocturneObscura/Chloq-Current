#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <optional>
#include "deadline_ticks.hpp"

using InterruptClock = void (WINAPI *)(PULONGLONG);

static InterruptClock load_clock(HMODULE module, const char* name) {
  InterruptClock fn = nullptr;
  FARPROC addr = GetProcAddress(module, name);
  if (!addr) return nullptr;
  static_assert(sizeof(fn) == sizeof(addr));
  std::memcpy(&fn, &addr, sizeof(fn));
  return fn;
}

struct Sample { uint64_t biased, unbiased, uptime_ms; };
static Sample capture(InterruptClock biased, InterruptClock unbiased) {
  ULONGLONG b{}, u{};
  // The close succession of the samples is advisory; no absolute equality
  // across sources is assumed.
  const auto uptime = GetTickCount64();
  biased(&b);
  unbiased(&u);
  return {b, u, uptime};
}

static bool receipt(const char* event, const Sample& s, const char* deadline = "not-ended") {
  std::cout << "{\"event\":\"" << event << "\",\"biased100ns\":\"" << s.biased
            << "\",\"unbiased100ns\":\"" << s.unbiased << "\",\"uptimeMs\":\"" << s.uptime_ms
            << "\",\"deadline\":\"" << deadline << "\"}\n" << std::flush;
  return static_cast<bool>(std::cout);
}

int main(int argc, char**) {
  if (argc != 1) return 2;
  const auto module = GetModuleHandleW(L"kernel32.dll");
  if (!module) return 2;
  const auto biased = load_clock(module, "QueryInterruptTimePrecise");
  const auto unbiased = load_clock(module, "QueryUnbiasedInterruptTimePrecise");
  if (!biased || !unbiased) {
    std::cerr << "Precise Windows clock symbols unavailable\n";
    return 2;
  }
  const auto start = capture(biased, unbiased);
  InterruptDeadline deadline(start.biased, 50000000); // 5 seconds at 100 ns.
  if (!receipt("armed", start) || std::cin.get() != '\n') return 2;
  const auto end = capture(biased, unbiased);
  const auto state = deadline.sample(end.biased);
  if (state == DeadlineOutcome::unavailable || end.unbiased < start.unbiased ||
      end.uptime_ms < start.uptime_ms) return 2;
  return receipt("observed", end, state == DeadlineOutcome::expired ? "expired" : "within") ? 0 : 2;
}
