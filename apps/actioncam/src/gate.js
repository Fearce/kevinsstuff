import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const KEY_BYTES = 32;
const SESSION_MS = 30 * 24 * 60 * 60_000;
export const COOKIE = "actioncam";

/** `scrypt:<salt>:<key>`, both base64url. The password itself is kept nowhere. */
export async function hashPassword(password, salt = randomBytes(16)) {
  const key = await derive(password.normalize("NFC"), salt, KEY_BYTES);
  return `scrypt:${salt.toString("base64url")}:${key.toString("base64url")}`;
}

/** Decides who may watch: one shared password, then a signed cookie. Changing the password ends every session. */
export class Gate {
  #salt;
  #key;
  #secret;
  #now;
  #limits;
  #failures = new Map();

  constructor({ passwordHash, secret, now = Date.now, maxFailures = 8, windowMs = 15 * 60_000 }) {
    const [scheme, salt, key] = (passwordHash ?? "").split(":");
    if (scheme !== "scrypt" || !salt || Buffer.from(key ?? "", "base64url").length !== KEY_BYTES) throw new Error("ACTIONCAM_PASSWORD_HASH is missing or malformed");
    if (!secret || secret.length < 32) throw new Error("ACTIONCAM_SECRET is missing or too short");
    this.#salt = Buffer.from(salt, "base64url");
    this.#key = Buffer.from(key, "base64url");
    this.#secret = `${secret}|${passwordHash}`;
    this.#now = now;
    this.#limits = { maxFailures, windowMs };
  }

  /** @returns {Promise<"ok" | "wrong" | "locked">} */
  async check(visitor, attempt) {
    const record = this.#record(visitor);
    if (record.count >= this.#limits.maxFailures) return "locked";
    // Counted before the slow part, so guesses sent side by side cannot slip past the limit.
    record.count += 1;
    if (typeof attempt !== "string" || attempt.length === 0 || attempt.length > 200) return "wrong";
    const key = await derive(attempt.normalize("NFC"), this.#salt, KEY_BYTES);
    if (!timingSafeEqual(key, this.#key)) return "wrong";
    this.#failures.delete(visitor);
    return "ok";
  }

  #record(visitor) {
    const now = this.#now();
    if (this.#failures.size > 5_000) {
      for (const [who, { start }] of this.#failures) if (now - start >= this.#limits.windowMs) this.#failures.delete(who);
    }
    let record = this.#failures.get(visitor);
    if (!record || now - record.start >= this.#limits.windowMs) {
      record = { start: now, count: 0 };
      this.#failures.set(visitor, record);
    }
    return record;
  }

  #sign(text) {
    return createHmac("sha256", this.#secret).update(text).digest("base64url");
  }

  newSession() {
    const body = `${this.#now() + SESSION_MS}.${randomBytes(12).toString("base64url")}`;
    return { value: `${body}.${this.#sign(body)}`, maxAge: SESSION_MS / 1000 };
  }

  /** The browser behind this cookie, the same word as long as it is signed in. `null` for anybody else. */
  viewer(value) {
    const [until, id, signature] = (value ?? "").split(".");
    if (!until || !id || !signature) return null;
    const expected = Buffer.from(this.#sign(`${until}.${id}`));
    const given = Buffer.from(signature);
    return given.length === expected.length && timingSafeEqual(given, expected) && Number(until) > this.#now() ? id : null;
  }
}

const sha256 = (text) => createHash("sha256").update(text).digest();

/** For a program that delivers pictures. Only the SHA-256 of its token is known here, so the settings can be read aloud. */
export function tokenCheck(tokenHash) {
  if (!/^[0-9a-f]{64}$/.test(tokenHash ?? "")) throw new Error("a token's SHA-256 is missing or malformed");
  const expected = Buffer.from(tokenHash, "hex");
  return (header) => timingSafeEqual(sha256((header ?? "").replace(/^Bearer /, "")), expected);
}
