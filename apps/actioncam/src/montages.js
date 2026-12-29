import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

const text = (value, most) => String(value ?? "").slice(0, most);
const number = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);

const file = (about) => ({ number: about.number, made: number(about.made), seconds: number(about.seconds), bytes: number(about.bytes), sha256: text(about.sha256, 64) });
const fighters = (fight) => ({
  lane: text(fight?.lane, 12), name: text(fight?.name, 40), class: text(fight?.class, 20), level: number(fight?.level), zone: text(fight?.zone, 60),
  beaten: (Array.isArray(fight?.beaten) ? fight.beaten : []).slice(0, 10).map((who) => text(who, 60)),
});

/** Only what the page draws, in the shape it expects. */
const cleanMontage = (about) => ({
  ...file(about), from: number(about.from), to: number(about.to),
  fights: (Array.isArray(about.fights) ? about.fights : []).slice(0, 200).map((fight) => ({ at: number(fight?.at), clip: number(fight?.clip), ...fighters(fight) })),
});
const cleanClip = (about) => ({ ...file(about), fought: number(about.fought), outcome: text(about.outcome, 12), lowest: Number.isFinite(about.lowest) ? about.lowest : null, ...fighters(about) });

const sizeOf = (path) => stat(path).then((found) => found.size, () => 0);

async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Finished videos of one kind on the disk, `<number>.mp4` with a cover and a description. An unfinished one is `<number>.part`. */
class Videos {
  #folder;
  #most;
  #clean;
  #known = new Map();
  #busy = new Set();

  constructor({ folder, mostBytes, clean }) {
    this.#folder = folder;
    this.#most = mostBytes;
    this.#clean = clean;
  }

  async open() {
    await mkdir(this.#folder, { recursive: true });
    for (const name of await readdir(this.#folder)) {
      if (!/^\d{1,6}\.json$/.test(name)) continue;
      try {
        const about = this.#clean(JSON.parse(await readFile(join(this.#folder, name), "utf8")));
        if ((await sizeOf(this.file(about.number, "mp4"))) === about.bytes) this.#known.set(about.number, about);
      } catch { /* a half-written description hides one video, not the page */ }
    }
    return this;
  }

  file(id, kind) {
    return join(this.#folder, `${id}.${kind}`);
  }

  has(id) {
    return this.#known.has(id);
  }

  /** The newest first. */
  get list() {
    return [...this.#known.values()].sort((a, b) => b.number - a.number);
  }

  async cover(id, data) {
    if (data[0] !== 0xff || data[1] !== 0xd8) return false;
    await writeFile(this.file(id, "jpg"), data);
    return true;
  }

  videoSize(id) {
    return this.has(id) ? this.#known.get(id).bytes : sizeOf(this.file(id, "part"));
  }

  /** Returns the size now. A piece that does not belong at the end changes nothing. */
  async add(id, at, data) {
    if (this.has(id) || this.#busy.has(id)) return this.videoSize(id);
    this.#busy.add(id);
    try {
      const path = this.file(id, "part");
      if ((await sizeOf(path)) === at && at + data.length <= this.#most) await appendFile(path, data);
      return await sizeOf(path);
    } finally {
      this.#busy.delete(id);
    }
  }

  /** @returns {Promise<boolean>} false when the video is not what the description says; it is then thrown away */
  async publish(about) {
    const wanted = this.#clean(about);
    const id = wanted.number;
    if (this.has(id)) {
      const existing = this.#known.get(id);
      if (existing.sha256 !== wanted.sha256 || existing.bytes !== wanted.bytes) return false;
      if (JSON.stringify(existing) !== JSON.stringify(wanted)) {
        await writeFile(this.file(id, "next"), JSON.stringify(wanted));
        await rename(this.file(id, "next"), this.file(id, "json"));
        this.#known.set(id, wanted);
      }
      return true;
    }
    if (this.#busy.has(id)) return false;
    this.#busy.add(id);
    try {
      const part = this.file(id, "part");
      const whole = wanted.bytes > 0 && (await sizeOf(part)) === wanted.bytes && (await sha256(part)) === wanted.sha256;
      if (!whole) {
        await rm(part, { force: true });
        return false;
      }
      await rename(part, this.file(id, "mp4"));
      await writeFile(this.file(id, "next"), JSON.stringify(wanted));
      await rename(this.file(id, "next"), this.file(id, "json"));
      this.#known.set(id, wanted);
      await this.#makeRoom();
      return true;
    } finally {
      this.#busy.delete(id);
    }
  }

  /** Removes a published video from memory and disk (e.g. retiring old silent montages). */
  async remove(id) {
    if (!this.has(id) || this.#busy.has(id)) return false;
    this.#busy.add(id);
    try {
      this.#known.delete(id);
      for (const kind of ["json", "mp4", "jpg", "part"]) await rm(this.file(id, kind), { force: true });
      return true;
    } finally {
      this.#busy.delete(id);
    }
  }

  /** The disk is shared with other sites. The oldest go first, the newest always stays. */
  async #makeRoom() {
    const all = this.list;
    let bytes = 0;
    for (const [i, video] of all.entries()) {
      bytes += video.bytes;
      if (i === 0 || bytes <= this.#most) continue;
      this.#known.delete(video.number);
      for (const kind of ["json", "mp4", "jpg"]) await rm(this.file(video.number, kind), { force: true });
    }
  }
}

/** One won fight each, whole. */
export class Clips extends Videos {
  constructor({ folder, mostBytes = 6e9 }) {
    super({ folder, mostBytes, clean: cleanClip });
  }
}

/** The best fights, three to five minutes of them. */
export class Montages extends Videos {
  #status;
  #footage = null;

  constructor({ folder, mostBytes = 12e9 }) {
    super({ folder, mostBytes, clean: cleanMontage });
    this.#status = join(folder, "footage.json");
  }

  async open() {
    await super.open();
    this.#footage = await readFile(this.#status, "utf8").then(JSON.parse, () => null);
    return this;
  }

  /** How much is filmed for the next one. */
  get footage() {
    return this.#footage;
  }

  async setFootage(status) {
    const next = { seconds: number(status?.seconds), fights: number(status?.fights), wanted: number(status?.wanted) };
    if (JSON.stringify(next) === JSON.stringify(this.#footage)) return;
    this.#footage = next;
    await writeFile(this.#status, JSON.stringify(next));
  }
}

/** `bytes=100-199` of a file this long. `null` for the whole file, `false` for a part that is not there. */
export function range(header, size) {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!asked || (asked[1] === "" && asked[2] === "")) return null;
  const from = asked[1] === "" ? Math.max(0, size - Number(asked[2])) : Number(asked[1]);
  const to = asked[1] === "" || asked[2] === "" ? size - 1 : Math.min(Number(asked[2]), size - 1);
  return from <= to && from < size ? { from, to } : false;
}
