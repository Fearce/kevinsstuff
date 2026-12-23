const PRESENT_MS = 15_000;

/** Who is watching, and whether a picture should be made at all. */
export class Audience {
  #now;
  #patience;
  #tabs = new Map();
  #seen = -Infinity;

  constructor({ now = Date.now, patienceMs = 30_000 } = {}) {
    this.#now = now;
    this.#patience = patienceMs;
  }

  /** An open, visible page says so every few seconds. */
  watching(tab) {
    if (this.#tabs.size < 500 || this.#tabs.has(tab)) this.#tabs.set(tab, this.#now());
    this.#seen = this.#now();
  }

  /** A phone in full screen may run no script, but it goes on asking for the stream. */
  playing() {
    this.#seen = this.#now();
  }

  left(tab) {
    this.#tabs.delete(tab);
  }

  get count() {
    const now = this.#now();
    for (const [tab, at] of this.#tabs) if (now - at > PRESENT_MS) this.#tabs.delete(tab);
    return Math.max(this.#tabs.size, now - this.#seen < PRESENT_MS ? 1 : 0);
  }

  get wanted() {
    return this.#now() - this.#seen < this.#patience;
  }
}
