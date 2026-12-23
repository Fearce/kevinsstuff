import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

const text = (value, most) => String(value ?? "").slice(0, most);
const number = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);

/** Only what the page draws, in the shape it expects. */
function clean(about) {
  return {
    number: about.number, made: number(about.made), seconds: number(about.seconds), from: number(about.from), to: number(about.to), bytes: number(about.bytes), sha256: text(about.sha256, 64),
    fights: (Array.isArray(about.fights) ? about.fights : []).slice(0, 200).map((fight) => ({
      at: number(fight?.at), name: text(fight?.name, 40), class: text(fight?.class, 20), level: number(fight?.level), zone: text(fight?.zone, 60),
      beaten: (Array.isArray(fight?.beaten) ? fight.beaten : []).slice(0, 10).map((who) => text(who, 60)),
    })),
  };
}

const sizeOf = (path) => stat(path).then((found) => found.size, () => 0);

async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Finished montages on the disk, `<number>.mp4` with a cover and a description. An unfinished one is `<number>.part`. */
export class Montages {
  #folder;
  #most;
  #known = new Map();
  #footage = null;
  #busy = new Set();

  constructor({ folder, mostBytes = 12e9 }) {
    this.#folder = folder;
    this.#most = mostBytes;
  }

  async open() {
    await mkdir(this.#folder, { recursive: true });
    for (const name of await readdir(this.#folder)) {
      if (!/^\d{1,6}\.json$/.test(name)) continue;
      try {
        const about = clean(JSON.parse(await readFile(join(this.#folder, name), "utf8")));
        if ((await sizeOf(this.file(about.number, "mp4"))) === about.bytes) this.#known.set(about.number, about);
      } catch { /* a half-written description hides one montage, not the page */ }
    }
    this.#footage = await readFile(join(this.#folder, "footage.json"), "utf8").then(JSON.parse, () => null);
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

  /** How much is filmed for the next one. */
  get footage() {
    return this.#footage;
  }

  async setFootage(status) {
    const next = { seconds: number(status?.seconds), fights: number(status?.fights), wanted: number(status?.wanted) };
    if (JSON.stringify(next) === JSON.stringify(this.#footage)) return;
    this.#footage = next;
    await writeFile(join(this.#folder, "footage.json"), JSON.stringify(next));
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
    const wanted = clean(about);
    const id = wanted.number;
    if (this.has(id)) return this.#known.get(id).sha256 === wanted.sha256;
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

  /** The disk is shared with other sites. The oldest go first, the newest always stays. */
  async #makeRoom() {
    const all = this.list;
    let bytes = 0;
    for (const [i, montage] of all.entries()) {
      bytes += montage.bytes;
      if (i === 0 || bytes <= this.#most) continue;
      this.#known.delete(montage.number);
      for (const kind of ["json", "mp4", "jpg"]) await rm(this.file(montage.number, kind), { force: true });
    }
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
