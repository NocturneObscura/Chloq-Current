// Samples must explicitly exclude CHLOQ model loading/inference. Busy transitions
// reset the baseline so its allocations cannot masquerade as background bursts.
export class BackgroundMemoryWindow {
  constructor({ windowMs = 300000, maxSamples = 120, fallbackBurstMb = 600 } = {}) {
    if (!Number.isFinite(windowMs) || windowMs <= 0 || !Number.isInteger(maxSamples) || maxSamples < 3 || maxSamples > 1200 ||
        !Number.isFinite(fallbackBurstMb) || fallbackBurstMb < 0) throw new Error('Invalid memory window configuration');
    this.windowMs = windowMs; this.maxSamples = maxSamples;
    this.fallbackBurstMb = fallbackBurstMb; this.samples = []; this.previous = null;
  }
  observe({ availableMb, totalMb, timestamp = Date.now(), chloqBusy }) {
    if (chloqBusy !== false || !Number.isFinite(availableMb) || !Number.isFinite(totalMb) ||
        totalMb <= 0 || availableMb < 0 || availableMb > totalMb || !Number.isFinite(timestamp)) {
      this.previous = null; return false;
    }
    if (this.previous && timestamp <= this.previous.timestamp) return false;
    this.samples = this.samples.filter(sample => timestamp - sample.timestamp <= this.windowMs);
    if (this.previous && timestamp - this.previous.timestamp <= this.windowMs)
      this.samples.push({ timestamp, dropMb: Math.max(0, this.previous.availableMb - availableMb) });
    this.samples = this.samples.slice(-this.maxSamples);
    this.previous = { timestamp, availableMb };
    return true;
  }
  reserve({ totalMb, explicitPercent, nowMs = Date.now() } = {}) {
    if (!Number.isFinite(nowMs)) return { valid: false, reason: 'INVALID_MEASUREMENT_TIME' };
    this.samples = this.samples.filter(sample => nowMs >= sample.timestamp && nowMs - sample.timestamp <= this.windowMs);
    if (explicitPercent !== undefined && (!Number.isFinite(explicitPercent) || explicitPercent < 5 || explicitPercent > 50 || !Number.isFinite(totalMb) || totalMb <= 0))
      return { valid: false, reason: 'INVALID_RESERVE_OVERRIDE' };
    const observed = this.previous && nowMs >= this.previous.timestamp && nowMs - this.previous.timestamp <= this.windowMs && this.samples.length >= 3;
    const burstMb = observed ? Math.ceil(Math.max(...this.samples.map(sample => sample.dropMb))) : this.fallbackBurstMb;
    const explicitMb = explicitPercent === undefined ? 0 : Math.ceil(totalMb * explicitPercent / 100);
    return { valid: true, osReserveMb: 900, backgroundBurstMb: burstMb,
      reserveMb: Math.max(900 + burstMb, explicitMb), sampleCount: this.samples.length,
      measurementStatus: observed ? 'observed_background' : 'conservative_fallback' };
  }
}
