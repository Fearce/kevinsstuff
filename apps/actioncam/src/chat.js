import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { line } from "./words.js";

const MOST_KEPT = 200;
const KEPT_MS = 7 * 24 * 60 * 60_000;
const MOST_NAME = 24;
const MOST_TEXT = 300;
/** Quick enough for a cheer after a kill, too slow to fill the window. */
const MOST_IN_BURST = 5;
const BURST_MS = 8_000;
const COLOURS = 8;
const SAVE_AFTER_MS = 2_000;

/** The viewers' own talk beside the show. It stays here: neither the PC nor an agent gets to read it. */
export class Chat {
  #file;
  #now;
  #all = [];
  #last = 0;
  #recent = new Map();
  #listeners = new Set();
  #timer = null;
  #saving = Promise.resolve();
  #log;

  constructor({ file = null, now = Date.now, log = () => {} } = {}) {
    this.#file = file;
    this.#now = now;
    this.#log = log;
  }

  async open() {
    if (!this.#file) return this;
    try {
      const { last, messages } = JSON.parse(await readFile(this.#file, "utf8"));
      if (Array.isArray(messages) && Number.isSafeInteger(last)) [this.#all, this.#last] = [messages.slice(-MOST_KEPT), last];
    } catch (error) {
      if (error.code !== "ENOENT") await rename(this.#file, `${this.#file}.broken`).catch(() => {});
    }
    return this;
  }

  /** The number of the newest message. Every message has the next one. */
  get last() {
    return this.#last;
  }

  /** What came after this number, as this viewer sees it. A number from before a lost file gets everything. */
  since(number, viewer) {
    const who = this.#badge(viewer);
    const from = number > this.#last ? 0 : number;
    return this.#all.filter((message) => message.id > from && this.#now() - message.at < KEPT_MS)
      .map(({ id, at, name, text, who: by }) => ({ id, at, name, text, colour: parseInt(by.slice(0, 2), 16) % COLOURS, own: by === who }));
  }

  /** The same browser always gets the same colour, and nobody can read its session from it. */
  #badge(viewer) {
    return createHash("sha256").update(`chat ${viewer}`).digest("hex").slice(0, 12);
  }

  /** @returns {"ok" | "empty" | "too fast"} `key` names one try to send: when the answer got lost, the next one says it again. */
  say(viewer, { name, text, key }) {
    const words = line(text, MOST_TEXT);
    if (!words) return "empty";
    const now = this.#now();
    for (const [by, said] of this.#recent) if (now - said.at(-1).at >= 60_000) this.#recent.delete(by);
    const own = this.#recent.get(viewer) ?? [];
    if (typeof key === "string" && own.some((said) => said.key === key)) return "ok";
    if (own.filter(({ at }) => now - at < BURST_MS).length >= MOST_IN_BURST) return "too fast";
    this.#recent.set(viewer, [...own, { at: now, key }].slice(-MOST_IN_BURST * 2));
    this.#last += 1;
    this.#all = [...this.#all, { id: this.#last, at: now, name: line(name, MOST_NAME) || "Somebody", text: words, who: this.#badge(viewer) }].slice(-MOST_KEPT);
    for (const heard of [...this.#listeners]) heard();
    this.#saveSoon();
    return "ok";
  }

  /** Resolves with the next message, or after this long. `leave` is called with a function that ends the wait. */
  next(ms, leave) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.#listeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.#listeners.add(done);
      leave(done);
    });
  }

  /** Many messages in a row are one write. */
  #saveSoon() {
    if (!this.#file || this.#timer) return;
    this.#timer = setTimeout(() => this.save(), SAVE_AFTER_MS);
    this.#timer.unref();
  }

  save() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (!this.#file) return this.#saving;
    const text = JSON.stringify({ last: this.#last, messages: this.#all });
    this.#saving = this.#saving.then(async () => {
      await writeFile(`${this.#file}.next`, text);
      await rename(`${this.#file}.next`, this.#file);
    }).catch(this.#log);
    return this.#saving;
  }
}
