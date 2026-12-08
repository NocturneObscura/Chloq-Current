#pragma once
#include <cstdint>
#include <optional>

enum class DeadlineOutcome { within, expired, unavailable };

// Pure contract: ticks must originate from the same directly trusted
// suspend-inclusive native clock and same process boot. No wall-clock or
// unbiased fallback. Windows job/slot cleanup evidence is separate.
class InterruptDeadline {
 public:
  InterruptDeadline(std::optional<uint64_t> start, uint64_t budget)
     : start_(start.value_or(0)), last_(start_), budget_(budget),
       lost_(!start || budget == 0) {}

  DeadlineOutcome sample(std::optional<uint64_t> now) {
    if (!now || *now < last_) lost_ = true;
    if (lost_) return DeadlineOutcome::unavailable;
    last_ = *now;
    return last_ - start_ >= budget_ ? DeadlineOutcome::expired : DeadlineOutcome::within;
  }

 private:
  uint64_t start_, last_, budget_;
  bool lost_;
};
