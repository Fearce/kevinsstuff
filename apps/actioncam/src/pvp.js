import { readFile, rename, writeFile } from "node:fs/promises";

const MAX_FIGHTS = 500;
const text = (value, most) => String(value ?? "").trim().slice(0, most);
const num = (value) => (Number.isFinite(value) && value >= 0 ? value : 0);

/** Normalizes one PvP fight entry to what the page draws. Returns `null` when required fields are missing. */
export function cleanFight(entry) {
  if (!entry || typeof entry !== "object") return null;
  const id = text(entry.id, 80);
  const fought = Number(entry.fought);
  const outcome = entry.outcome === "won" || entry.outcome === "lost" ? entry.outcome : null;
  if (!id || !Number.isFinite(fought) || fought <= 0 || !outcome) return null;
  const partRaw = entry.partPct;
  const clipRaw = entry.clip;
  const clip = Number.isInteger(clipRaw) && clipRaw > 0 ? clipRaw : null;
  const clipReason = clip ? null : (text(entry.clipReason, 100) || null);
  return {
    id,
    fought: Math.round(fought),
    lane: text(entry.lane, 12),
    name: text(entry.name, 40) || "Unknown",
    class: text(entry.class, 20),
    level: Math.round(num(entry.level)),
    zone: text(entry.zone, 60),
    outcome,
    opponent: text(entry.opponent, 140) || "enemy player",
    partPct: Number.isFinite(partRaw) && partRaw >= 0 ? Math.round(partRaw) : null,
    clip,
    ...(clipReason ? { clipReason } : {}),
  };
}

/** Keeps the newest PvP wins and losses on disk, deduplicated by `id`. */
export class PvpLog {
  #file;
  #byId = new Map();
  #writing = Promise.resolve();

  constructor({ file = null } = {}) {
    this.#file = file;
  }

  async open() {
    if (!this.#file) return this;
    try {
      const raw = JSON.parse(await readFile(this.#file, "utf8"));
      const items = Array.isArray(raw) ? raw : Array.isArray(raw?.fights) ? raw.fights : [];
      for (const item of items) {
        const clean = cleanFight(item);
        if (clean) this.#byId.set(clean.id, clean);
      }
      this.#trim();
    } catch (error) {
      if (error.code !== "ENOENT") {
        await rename(this.#file, `${this.#file}.broken`).catch(() => {});
      }
    }
    return this;
  }

  get list() {
    return [...this.#byId.values()].sort((a, b) => b.fought - a.fought || b.id.localeCompare(a.id));
  }

  /** Accepts one fight object or an array of them. Returns how many entries were added or updated. */
  async add(input) {
    const entries = Array.isArray(input) ? input : [input];
    let changed = 0;
    for (const entry of entries) {
      const next = cleanFight(entry);
      if (!next) continue;
      const existing = this.#byId.get(next.id);
      const clip = next.clip ?? existing?.clip ?? null;
      const clipReason = clip ? undefined : (next.clipReason ?? existing?.clipReason);
      const merged = existing
        ? { ...existing, ...next, clip, partPct: next.partPct ?? existing.partPct, ...(clipReason ? { clipReason } : {}) }
        : next;
      if (clip) delete merged.clipReason;
      if (!existing || JSON.stringify(existing) !== JSON.stringify(merged)) {
        this.#byId.set(merged.id, merged);
        changed += 1;
      }
    }
    if (changed > 0) {
      this.#trim();
      await this.#save();
    }
    return changed;
  }

  #trim() {
    const all = this.list;
    if (all.length <= MAX_FIGHTS) return;
    this.#byId = new Map(all.slice(0, MAX_FIGHTS).map((fight) => [fight.id, fight]));
  }

  #save() {
    if (!this.#file) return Promise.resolve();
    const snapshot = JSON.stringify({ fights: this.list }, null, 2);
    const write = async () => {
      await writeFile(`${this.#file}.next`, snapshot);
      await rename(`${this.#file}.next`, this.#file);
    };
    this.#writing = this.#writing.then(write, write);
    return this.#writing;
  }
}
