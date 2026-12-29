import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

const BUILD_ID = /^[0-9a-f]{8,64}$/;
const VERSION = /^[A-Za-z0-9._-]{1,32}$/;
const COMMIT = /^[0-9a-f]{6,40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const SIG_HEX = /^[0-9a-f]{128}$/;
const BUNDLE_FILE = /^[0-9a-f]{8,64}\.zip$/;
const DEFAULT_MAX_BYTES = 128 * 1024 * 1024;
const DEFAULT_MAX_KEEP = 5;

const sizeOf = (path) => stat(path).then((found) => found.size, () => 0);

async function sha256(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

function cleanManifest(raw) {
  if (!raw || typeof raw !== "object") return null;
  const build = String(raw.build ?? "").toLowerCase();
  const version = String(raw.version ?? "").trim();
  const commit = String(raw.commit ?? "").toLowerCase();
  const file = String(raw.file ?? "").toLowerCase();
  const digest = String(raw.sha256 ?? "").toLowerCase();
  const signature = String(raw.signature ?? "").toLowerCase();
  const size = Number(raw.size);
  const publishedAt = Number(raw.published_at_s);
  const note = String(raw.note ?? "").trim().slice(0, 200);
  if (!BUILD_ID.test(build) || !VERSION.test(version) || !COMMIT.test(commit)) return null;
  if (file !== `${build}.zip` || !SHA256.test(digest) || !SIG_HEX.test(signature)) return null;
  if (!Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(publishedAt) || publishedAt <= 0) return null;
  return { version, build, commit, published_at_s: publishedAt, file, size, sha256: digest, signature, note };
}

/**
 * Signed bot release bundles stored on disk beside the action-cam footage.
 * Only the PC with its ingest token may upload and publish; any bot fetches over HTTPS
 * and checks the Ed25519 signature and SHA-256 against its pinned public key.
 */
export class Releases {
  #folder;
  #maxBytes;
  #maxKeep;
  #latest = null;
  #latestRaw = null;
  #known = new Map();
  #busy = new Set();

  constructor({ folder, maxBytes = DEFAULT_MAX_BYTES, maxKeep = DEFAULT_MAX_KEEP }) {
    this.#folder = folder;
    this.#maxBytes = maxBytes;
    this.#maxKeep = maxKeep;
  }

  async open() {
    await mkdir(this.#folder, { recursive: true });
    for (const name of await readdir(this.#folder)) {
      if (!BUNDLE_FILE.test(name)) continue;
      const build = name.slice(0, -4);
      const bytes = await sizeOf(join(this.#folder, name));
      if (bytes > 0) this.#known.set(build, { build, file: name, size: bytes });
    }
    try {
      const raw = await readFile(join(this.#folder, "latest.json"), "utf8");
      const parsed = cleanManifest(JSON.parse(raw));
      if (parsed && this.#known.has(parsed.build)) {
        this.#latest = parsed;
        this.#latestRaw = JSON.stringify(parsed);
      }
    } catch { /* no release published yet */ }
    return this;
  }

  get latest() {
    return this.#latest;
  }

  get latestRaw() {
    return this.#latestRaw;
  }

  get list() {
    return [...this.#known.values()];
  }

  file(name) {
    if (!BUNDLE_FILE.test(name)) return null;
    const build = name.slice(0, -4);
    return this.#known.has(build) ? join(this.#folder, name) : null;
  }

  partPath(build) {
    return join(this.#folder, `${build}.zip.part`);
  }

  zipPath(build) {
    return join(this.#folder, `${build}.zip`);
  }

  bundleSize(build) {
    if (!BUILD_ID.test(build)) return Promise.resolve(0);
    return this.#known.has(build) ? Promise.resolve(this.#known.get(build).size) : sizeOf(this.partPath(build));
  }

  /** Append one chunk at `at` (or start over when `at === 0`). */
  async add(build, at, data) {
    if (!BUILD_ID.test(build) || !Number.isSafeInteger(at) || at < 0) return null;
    if (this.#known.has(build) || this.#busy.has(build)) return this.bundleSize(build);
    if (at + data.length > this.#maxBytes) return -1;
    this.#busy.add(build);
    try {
      const part = this.partPath(build);
      if (at === 0) {
        await writeFile(part, data);
      } else if ((await sizeOf(part)) === at) {
        await appendFile(part, data);
      }
      return await sizeOf(part);
    } finally {
      this.#busy.delete(build);
    }
  }

  /** Verify uploaded zip matches signed manifest size & SHA-256, then atomically publish `latest.json`. */
  async publish(raw) {
    const manifest = cleanManifest(raw);
    if (!manifest || manifest.size > this.#maxBytes) return { ok: false, error: "bad manifest" };
    const { build } = manifest;
    if (this.#busy.has(build)) return { ok: false, error: "busy" };
    this.#busy.add(build);
    try {
      const zip = this.zipPath(build);
      if (!this.#known.has(build)) {
        const part = this.partPath(build);
        const ok = (await sizeOf(part)) === manifest.size && (await sha256(part)) === manifest.sha256;
        if (!ok) {
          await rm(part, { force: true });
          return { ok: false, error: "the uploaded bundle does not match its size or sha256" };
        }
        await rename(part, zip);
        this.#known.set(build, { build, file: manifest.file, size: manifest.size, published_at_s: manifest.published_at_s });
      } else {
        const ok = (await sizeOf(zip)) === manifest.size && (await sha256(zip)) === manifest.sha256;
        if (!ok) return { ok: false, error: "existing bundle differs from manifest" };
      }
      const encoded = JSON.stringify(manifest);
      const next = join(this.#folder, "latest.json.next");
      await writeFile(next, encoded);
      await rename(next, join(this.#folder, "latest.json"));
      this.#latest = manifest;
      this.#latestRaw = encoded;
      await this.#prune();
      return { ok: true, manifest };
    } finally {
      this.#busy.delete(build);
    }
  }

  async #prune() {
    if (this.#known.size <= this.#maxKeep) return;
    const entries = await Promise.all([...this.#known.keys()].map(async (build) => ({
      build,
      mtime: await stat(this.zipPath(build)).then((s) => s.mtimeMs, () => 0),
    })));
    entries.sort((a, b) => b.mtime - a.mtime);
    let kept = 0;
    for (const entry of entries) {
      if (entry.build === this.#latest?.build || kept < this.#maxKeep) {
        kept += 1;
        continue;
      }
      this.#known.delete(entry.build);
      await rm(this.zipPath(entry.build), { force: true });
    }
  }
}
