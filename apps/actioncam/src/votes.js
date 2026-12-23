const LASTS_MS = 3 * 60_000;

/** Which lane the viewers want to see next. One vote a browser; it can be moved or taken back, and ends by itself. */
export class Votes {
  #now;
  #lasts;
  #cast = new Map();

  constructor({ now = Date.now, lastsMs = LASTS_MS } = {}) {
    this.#now = now;
    this.#lasts = lastsMs;
  }

  #sweep() {
    const now = this.#now();
    for (const [viewer, vote] of this.#cast) if (now - vote.at >= this.#lasts) this.#cast.delete(viewer);
  }

  /** `null` takes the vote back. Voting for the same lane again changes nothing, so nobody holds it by pressing on. */
  cast(viewer, lane) {
    this.#sweep();
    if (lane === null) this.#cast.delete(viewer);
    else if (this.#cast.get(viewer)?.lane !== lane) this.#cast.set(viewer, { lane, at: this.#now() });
  }

  mine(viewer) {
    this.#sweep();
    const vote = this.#cast.get(viewer);
    return vote ? { lane: vote.lane, leftMs: vote.at + this.#lasts - this.#now() } : null;
  }

  /** For the show: every lane with votes, how old its oldest one is and when its newest one ends. */
  get tally() {
    this.#sweep();
    const now = this.#now();
    const lanes = new Map();
    for (const { lane, at } of this.#cast.values()) {
      const sum = lanes.get(lane) ?? { lane, count: 0, ageMs: 0, leftMs: 0 };
      sum.count += 1;
      sum.ageMs = Math.max(sum.ageMs, now - at);
      sum.leftMs = Math.max(sum.leftMs, at + this.#lasts - now);
      lanes.set(lane, sum);
    }
    return [...lanes.values()].sort((a, b) => b.count - a.count || b.ageMs - a.ageMs);
  }
}
