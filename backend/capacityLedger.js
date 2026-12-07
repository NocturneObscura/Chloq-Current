/**
 * In-process capacity reservation ledger. This prevents two requests from
 * independently observing the same free RAM and both loading a large model.
 * A future multi-process deployment must replace this with an external atomic
 * store; this implementation is intentionally scoped to one CHLOQ server.
 */
class CapacityLedger {
  constructor() {
    this.reservations = new Map();
  }

  get reservedRamMb() {
    return [...this.reservations.values()].reduce((sum, item) => sum + item.ramMb, 0);
  }

  reserve(id, ramMb, currentlyFreeMb, osReserveMb = 900) {
    if (!id || this.reservations.has(id)) return false;
    if (![ramMb, currentlyFreeMb, osReserveMb].every(Number.isFinite)
      || ramMb <= 0 || currentlyFreeMb < 0 || osReserveMb < 900) return false;
    const available = Math.max(0, currentlyFreeMb - this.reservedRamMb - osReserveMb);
    if (ramMb > available) return false;
    this.reservations.set(id, { ramMb, createdAt: Date.now() });
    return true;
  }

  release(id) {
    return this.reservations.delete(id);
  }

  snapshot() {
    return {
      reservedRamMb: this.reservedRamMb,
      reservations: [...this.reservations.entries()].map(([id, value]) => ({ id, ...value }))
    };
  }
}

export const capacityLedger = new CapacityLedger();
export { CapacityLedger };
