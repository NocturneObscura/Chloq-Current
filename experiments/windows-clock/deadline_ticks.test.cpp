#include "deadline_ticks.hpp"
#include <cassert>
#include <limits>

int main() {
  using enum DeadlineOutcome;
  InterruptDeadline live(100, 10);
  assert(live.sample(100) == within);
  assert(live.sample(109) == within);
  assert(live.sample(110) == expired);
  assert(live.sample(115) == expired);

  InterruptDeadline sleep_jump(10000000, 50000000);
  assert(sleep_jump.sample(12000000) == within);
  assert(sleep_jump.sample(120000000) == expired);

  InterruptDeadline failed_sample(9, 1);
  assert(failed_sample.sample(std::nullopt) == unavailable);
  assert(failed_sample.sample(10) == unavailable);

  InterruptDeadline reversal(1, 20);
  assert(reversal.sample(3) == within);
  assert(reversal.sample(2) == unavailable);
  assert(reversal.sample(30) == unavailable);

  assert(InterruptDeadline(std::nullopt, 1).sample(10) == unavailable);
  assert(InterruptDeadline(0, 0).sample(0) == unavailable);
  constexpr auto max = std::numeric_limits<uint64_t>::max();
  InterruptDeadline rollover(max - 3, 3);
  assert(rollover.sample(max - 1) == within);
  assert(rollover.sample(max) == expired);
  assert(rollover.sample(0) == unavailable);
}
