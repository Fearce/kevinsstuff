/** The last seconds of the show, in memory: the newest pieces and the playlist that names them. */
export class Stream {
  #kept;
  #listed;
  #now;
  #inits = new Map();
  #newest = null;
  #pieces = [];
  #next = 0;
  #breaksGone = 0;

  constructor({ listed = 8, kept = 16, now = Date.now } = {}) {
    this.#listed = listed;
    this.#kept = kept;
    this.#now = now;
  }

  describe(id, data) {
    this.#inits.set(id, data);
    this.#newest = id;
  }

  /** @returns {boolean} false when the piece belongs to a stream this server was never told about */
  add(init, seconds, data) {
    if (!this.#inits.has(init)) return false;
    const last = this.#pieces.at(-1);
    this.#pieces.push({ number: this.#next, init, seconds, data, at: this.#now(), breaks: last !== undefined && last.init !== init });
    this.#next += 1;
    while (this.#pieces.length > this.#kept) this.#drop();
    return true;
  }

  #drop() {
    const gone = this.#pieces.shift();
    if (gone.breaks) this.#breaksGone += 1;
    // The newest description may still be waiting for its first piece.
    const unused = gone.init !== this.#newest && !this.#pieces.some((piece) => piece.init === gone.init);
    if (unused) this.#inits.delete(gone.init);
  }

  clear() {
    while (this.#pieces.length > 0) this.#drop();
    this.#inits.clear();
  }

  /** Two pieces are there and the newest is fresh. */
  get playable() {
    return this.#pieces.length >= 2 && this.#now() - this.#pieces.at(-1).at < 8_000;
  }

  piece(number) {
    return this.#pieces.find((piece) => piece.number === number)?.data ?? null;
  }

  init(id) {
    return this.#inits.get(id) ?? null;
  }

  playlist() {
    const shown = this.#pieces.slice(-this.#listed);
    const before = this.#pieces.slice(0, -this.#listed);
    const breaksBefore = this.#breaksGone + [...before, shown[0]].filter((piece) => piece.breaks).length;
    const longest = Math.max(1, ...shown.map((piece) => Math.round(piece.seconds)));
    const lines = ["#EXTM3U", "#EXT-X-VERSION:7", `#EXT-X-TARGETDURATION:${longest}`, "#EXT-X-INDEPENDENT-SEGMENTS",
      `#EXT-X-MEDIA-SEQUENCE:${shown[0].number}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${breaksBefore}`];
    shown.forEach((piece, i) => {
      if (i > 0 && piece.breaks) lines.push("#EXT-X-DISCONTINUITY");
      if (i === 0 || piece.breaks) lines.push(`#EXT-X-MAP:URI="init-${piece.init}.mp4"`);
      lines.push(`#EXTINF:${piece.seconds.toFixed(5)},`, `${piece.number}.m4s`);
    });
    return `${lines.join("\n")}\n`;
  }
}
