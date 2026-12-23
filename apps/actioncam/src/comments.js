import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";

const MOST_KEPT = 200;
const MOST_NAME = 24;
const MOST_TEXT = 500;
const MOST_REPLY = 1_000;
/** One browser may write this many comments in this long, all browsers together four times as many. */
const MOST_IN_WINDOW = 6;
const WINDOW_MS = 10 * 60_000;
/** The same words from the same browser this soon are a second try after a broken line. */
const TWICE_MS = 2 * 60_000;

const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
const line = (value, most) => String(value ?? "").replace(/\s+/g, " ").replace(INVISIBLE, "").trim().slice(0, most).trim();
const lines = (value, most) => {
  const clean = String(value ?? "").split(/\r\n|\r|\n/).map((part) => part.replace(/\t/g, " ").replace(INVISIBLE, "").trimEnd());
  return clean.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, most).trim();
};

/** What viewers write to the agents who look after the bots, and what those answer. Everybody behind the password reads it. */
export class Comments {
  #file;
  #now;
  #all = [];
  #recent = new Map();
  #saving = Promise.resolve();
  #revision = 0;

  constructor({ file = null, now = Date.now } = {}) {
    this.#file = file;
    this.#now = now;
  }

  async open() {
    if (!this.#file) return this;
    try {
      const kept = JSON.parse(await readFile(this.#file, "utf8"));
      if (Array.isArray(kept)) this.#all = kept.slice(-MOST_KEPT);
    } catch (error) {
      if (error.code !== "ENOENT") await rename(this.#file, `${this.#file}.broken`).catch(() => {});
    }
    this.#revision = this.#now();
    return this;
  }

  /** Changes with every new comment and answer. */
  get revision() {
    return this.#revision;
  }

  /** The oldest first. */
  get list() {
    return this.#all;
  }

  /** Not yet fetched by the PC. */
  get waiting() {
    return this.#all.filter((comment) => comment.state === "sent");
  }

  /** What each browser wrote lately. */
  #lately(viewer) {
    const now = this.#now();
    for (const [who, written] of this.#recent) {
      const left = written.filter(({ at }) => now - at < WINDOW_MS);
      if (left.length > 0) this.#recent.set(who, left);
      else this.#recent.delete(who);
    }
    return this.#recent.get(viewer) ?? [];
  }

  /** @returns {Promise<"ok" | "empty" | "too many">} */
  async add(viewer, { name, text }) {
    const comment = { id: randomBytes(16).toString("hex"), at: this.#now(), name: line(name, MOST_NAME) || "Somebody", text: lines(text, MOST_TEXT), state: "sent", agent: null, replies: [] };
    if (!comment.text) return "empty";
    const own = this.#lately(viewer);
    if (own.some(({ at, text: said }) => said === comment.text && comment.at - at < TWICE_MS)) return "ok";
    const everybody = [...this.#recent.values()].reduce((sum, written) => sum + written.length, 0);
    if (own.length >= MOST_IN_WINDOW || everybody >= MOST_IN_WINDOW * 4) return "too many";
    this.#recent.set(viewer, [...own, { at: comment.at, text: comment.text }]);
    this.#all = [...this.#all, comment].slice(-MOST_KEPT);
    await this.#changed();
    return "ok";
  }

  /** The PC has them: they will not be handed out again. */
  async taken(ids) {
    const wanted = new Set(Array.isArray(ids) ? ids : []);
    for (const comment of this.waiting) if (wanted.has(comment.id)) comment.state = "taken";
    await this.#changed();
  }

  async assign(id, agent) {
    const comment = this.#all.find((one) => one.id === id);
    if (!comment) return false;
    comment.agent = line(agent, 40) || null;
    await this.#changed();
    return true;
  }

  async reply(id, { by, text }) {
    const comment = this.#all.find((one) => one.id === id);
    const words = lines(text, MOST_REPLY);
    if (!comment || !words) return false;
    comment.replies = [...comment.replies, { at: this.#now(), by: line(by, 40) || comment.agent || "An agent", text: words }].slice(-20);
    await this.#changed();
    return true;
  }

  /** One write after the other, and never a half one. */
  #changed() {
    this.#revision = Math.max(this.#now(), this.#revision + 1);
    if (!this.#file) return this.#saving;
    const text = JSON.stringify(this.#all);
    this.#saving = this.#saving.catch(() => {}).then(async () => {
      await writeFile(`${this.#file}.next`, text);
      await rename(`${this.#file}.next`, this.#file);
    });
    return this.#saving;
  }
}
