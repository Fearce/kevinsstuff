import { createHash } from "node:crypto";
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { extname, join, relative, sep } from "node:path";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { Audience } from "./audience.js";
import { Chat } from "./chat.js";
import { Comments } from "./comments.js";
import { COOKIE } from "./gate.js";
import { KEEP_CLIPS_MS, range } from "./montages.js";
import { Stream } from "./stream.js";
import { Votes } from "./votes.js";
import { Wishes } from "./wishes.js";

const MAX_FORM = 2_000;
const MAX_NOTE = 8_000;
const MAX_STATUS = 100_000;
const MAX_PIECE = 6_000_000;
const MAX_ABOUT = 200_000;
/** Cap open-ended MP4 byte ranges (bytes=N-) to 4 MiB so HTTP/2 & HTTP/3 proxies never stall a single 200 MB stream. */
const MP4_CHUNK_BYTES = 4 * 1024 * 1024;
/** The PC's waiting request is answered after this long even when nothing changed. */
const HOLD_MS = 25_000;
const PC_GONE_MS = 12_000;

const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * The visitor's address, for counting wrong passwords. Only the edge proxy can reach this server, and what the proxy
 * itself saw is the last entry. IPv6 counts by its /64, because one home has a whole one.
 */
export function visitor(req) {
  const hop = (req.headers["x-forwarded-for"] ?? "").split(",").at(-1).trim() || req.socket.remoteAddress || "";
  if (isIP(hop) !== 6 || hop.includes(".")) return hop;
  const [head, tail] = hop.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":");
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (part) => {
      size += part.length;
      if (size <= limit) parts.push(part);
    });
    req.on("end", () => (size > limit ? reject(new HttpError(413, "too large")) : resolve(Buffer.concat(parts))));
    req.on("error", reject);
  });
}

const COMPRESSIBLE = new Set([".html", ".css", ".js", ".svg", ".txt"]);

function compressAsset(body, ext) {
  if (!COMPRESSIBLE.has(ext) || body.length < 256) return { br: null, gzip: null };
  const br = brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } });
  const gzip = gzipSync(body, { level: 6 });
  return { br: br.length < body.length ? br : null, gzip: gzip.length < body.length ? gzip : null };
}

function loadFiles(folder) {
  const files = new Map();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const body = readFileSync(path);
    const ext = extname(entry.name);
    const hash = createHash("sha256").update(body).digest("base64url").slice(0, 16);
    const { br, gzip } = compressAsset(body, ext);
    files.set(relative(folder, path).split(sep).join("/"), {
      body, br, gzip, type: TYPES[ext] ?? "application/octet-stream", hash, tag: `"${hash}"`,
    });
  }
  return files;
}

const cookieOf = (req) => (req.headers.cookie ?? "").split(/;\s*/).find((pair) => pair.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

/** Changes with every file a browser gets, and with nothing else: an open page then loads itself anew. */
function buildOf(files) {
  const sum = createHash("sha256");
  for (const name of [...files.keys()].sort()) sum.update(`${name} ${files.get(name).hash}\n`);
  return sum.digest("base64url").slice(0, 16);
}

/** The page of one video. */
const VIDEO_PAGE = /^(?:clips|montages)\/[1-9]\d{0,5}$/;

/** A lane's name on the PC, such as `A` or `BR-1`. */
const LANE = /^[A-Za-z0-9-]{1,12}$/;

/** What the PC says about the show, cut down to what the page draws. */
function cleanShow(show) {
  if (!show || !Array.isArray(show.lanes)) return null;
  const number = (value) => (Number.isFinite(value) ? value : null);
  const text = (value, max = 140) => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, max) : null;
  };
  const isLane = (value) => typeof value === "string" && LANE.test(value);
  const cleanStep = (step) => {
    if (!step || typeof step !== "object") return null;
    const title = text(step.title, 120);
    if (!title) return null;
    const qid = Number.isInteger(step.quest_id ?? step.questId) && (step.quest_id ?? step.questId) > 0 ? (step.quest_id ?? step.questId) : null;
    return {
      action: text(step.action, 24) ?? "",
      ...(qid !== null && { questId: qid }),
      title,
      place: text(step.place, 60) ?? "",
      progress: text(step.progress, 48) ?? "",
      status: text(step.status, 16) ?? "",
    };
  };
  const cleanChange = (row) => {
    if (!row || typeof row !== "object") return null;
    const what = text(row.what, 120);
    if (!what) return null;
    const at = Number.isFinite(row.at_ms ?? row.atMs) ? Math.round(row.at_ms ?? row.atMs) : 0;
    return {
      atMs: at,
      tag: text(row.tag, 16) ?? "switch",
      what,
      reason: text(row.reason, 180) ?? "",
    };
  };
  const cleanPlan = (plan) => {
    if (!plan || typeof plan !== "object") return null;
    const now = cleanStep(plan.now);
    if (!now) return null;
    const last = cleanStep(plan.last);
    const next = Array.isArray(plan.next) ? plan.next.map(cleanStep).filter(Boolean).slice(0, 2) : [];
    const more = Array.isArray(plan.more) ? plan.more.map(cleanStep).filter(Boolean).slice(0, 6) : [];
    const changes = Array.isArray(plan.changes) ? plan.changes.map(cleanChange).filter(Boolean).slice(0, 10) : [];
    return {
      route: text(plan.route, 80) ?? "",
      why: text(plan.why, 200) ?? "",
      whyCode: text(plan.why_code ?? plan.whyCode, 48) ?? "",
      ...(last && { last }),
      now,
      next,
      ...(more.length > 0 && { more }),
      ...(changes.length > 0 && { changes }),
    };
  };
  return {
    shown: isLane(show.shown) ? show.shown : null,
    lanes: show.lanes.filter((lane) => isLane(lane?.id)).slice(0, 24).map((lane) => {
      const plan = cleanPlan(lane.plan);
      return {
        id: lane.id,
        name: String(lane.name ?? "").slice(0, 40),
        level: number(lane.level),
        xpHour: number(lane.xpHour),
        copperHour: number(lane.copperHour),
        // Optional richer fields from newer broadcasts; omitted when absent for wire compatibility.
        ...(text(lane.class, 24) && { class: text(lane.class, 24) }),
        ...(text(lane.race, 24) && { race: text(lane.race, 24) }),
        ...(text(lane.quests, 40) && { quests: text(lane.quests, 40) }),
        ...(text(lane.objectives, 40) && { objectives: text(lane.objectives, 40) }),
        ...(typeof lane.combat === "boolean" && { combat: lane.combat }),
        ...(lane.pvp === true && { pvp: true }),
        ...(text(lane.pvpEnemy, 140) && { pvpEnemy: text(lane.pvpEnemy, 140) }),
        // A lane that is let in, but has nothing to show now, and why.
        ...(text(lane.away) && { away: text(lane.away, 40) }),
        // Optional bot build & auto-update state, omitted when absent.
        ...(text(lane.build, 24) && { build: text(lane.build, 24) }),
        ...(text(lane.updateState, 40) && { updateState: text(lane.updateState, 40) }),
        ...(text(lane.updateDetail, 120) && { updateDetail: text(lane.updateDetail, 120) }),
        ...(text(lane.buildReason, 160) && { buildReason: text(lane.buildReason, 160) }),
        ...(plan && { plan }),
      };
    }),
  };
}

export function createCamServer({
  gate, isPc, publicDir, base = "/actioncam", secure = true, release = null, now = Date.now,
  stream = new Stream({ now }), audience = new Audience({ now }), montages = null, clips = null, pvp = null, wishes = new Wishes({ now }),
  votes = new Votes({ now }), comments = new Comments({ now }), chat = new Chat({ now }), holdMs = HOLD_MS, tickMs = 250, mp4ChunkBytes = MP4_CHUNK_BYTES, log = () => {},
}) {
  const files = loadFiles(publicDir);
  const build = buildOf(files);
  const watchPage = files.get("watch.html").body.toString().replace("%build%", build);
  const loginPage = files.get("login.html").body.toString().replaceAll("%base%", base);
  const shelves = { montages, clips };
  const pc = { asking: 0, seen: -Infinity, show: null, shownAt: -Infinity };
  const cookieHeader = (value, maxAge) => `${COOKIE}=${value}; Path=${base}/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

  const phase = () => {
    if (stream.playable) return "live";
    return pc.asking === 0 && now() - pc.seen > PC_GONE_MS ? "offline" : "starting";
  };

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { ...HEADERS, "Cache-Control": "no-store", ...headers, "Content-Length": Buffer.byteLength(body) });
    res.end(res.req.method === "HEAD" ? undefined : body);
  };
  const json = (res, status, value) => send(res, status, JSON.stringify(value), { "Content-Type": "application/json; charset=utf-8" });
  const page = (res, status, text) => send(res, status, text, { "Content-Type": TYPES[".html"] });
  /** `next` is where a shared link leads, once the password is right. */
  const askPassword = (res, status, message, next = "") => page(res, status, loginPage
    .replace("<!--message-->", message ? `<p class="refused" role="alert">${message}</p>` : "")
    .replace("<!--next-->", next ? `<input type="hidden" name="next" value="${next}">` : ""));

  function file(req, res, name) {
    const found = files.get(name);
    if (!found || extname(name) === ".html") throw new HttpError(404, "not found");
    const accept = String(req.headers["accept-encoding"] ?? "");
    const encoding = found.br && /\bbr\b/i.test(accept) ? "br" : found.gzip && /\bgzip\b/i.test(accept) ? "gzip" : null;
    const body = encoding === "br" ? found.br : encoding === "gzip" ? found.gzip : found.body;
    const tag = encoding ? `"${found.hash}-${encoding}"` : found.tag;
    const immutable = name.startsWith("fonts/") || name === "hls.light.min.js" || name === "icon.svg" || name === "faces.webp";
    const headers = {
      "Content-Type": found.type,
      ETag: tag,
      "Cache-Control": immutable ? "public, max-age=604800" : "no-cache",
      ...(found.br || found.gzip ? { Vary: "Accept-Encoding" } : {}),
      ...(encoding ? { "Content-Encoding": encoding } : {}),
    };
    if (req.headers["if-none-match"] === tag) {
      res.writeHead(304, { ...HEADERS, ...headers });
      res.end();
      return;
    }
    send(res, 200, body, headers);
  }

  /** What the PC should know, in every answer it gets while it sends: a vote reaches the show within a second. */
  const forPc = () => ({ votes: votes.tally, comments: comments.waiting.length });
  const showNow = () => (now() - pc.shownAt < 12_000 ? pc.show : null);
  const ballot = (viewer) => ({ votes: Object.fromEntries(votes.tally.map(({ lane, count }) => [lane, count])), mine: votes.mine(viewer) });

  async function login(req, res) {
    const form = new URLSearchParams((await readBody(req, MAX_FORM)).toString());
    const next = VIDEO_PAGE.test(form.get("next") ?? "") ? form.get("next") : "";
    const verdict = await gate.check(visitor(req), form.get("password"));
    if (verdict === "locked") return askPassword(res, 429, "Too many wrong tries. Wait a quarter of an hour.", next);
    if (verdict === "wrong") return askPassword(res, 401, "That is not the password.", next);
    const { value, maxAge } = gate.newSession();
    send(res, 303, "", { Location: `${base}/${next}`, "Set-Cookie": cookieHeader(value, maxAge) });
  }

  /** The PC's question whether to make a picture. The answer waits until it would be a new one. */
  async function wanted(res, known) {
    const end = Date.now() + holdMs;
    pc.asking += 1;
    try {
      while (!res.destroyed && audience.wanted === known && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, tickMs));
    } finally {
      pc.asking -= 1;
      pc.seen = now();
    }
    if (!audience.wanted) stream.clear();
    if (!res.destroyed) json(res, 200, { wanted: audience.wanted, viewers: audience.count, ...forPc() });
  }

  /** The log keeps a fight longer than its clip lives, and may name a clip that is still on its way. */
  function withLiveClip(fight) {
    if (!fight.clip || clips?.has(fight.clip)) return fight;
    const coming = fight.clip > (clips?.list[0]?.number ?? 0) && now() - fight.fought < KEEP_CLIPS_MS;
    return { ...fight, clip: null, clipReason: coming ? "Waiting for the clip…" : "Clip no longer kept" };
  }

  /** The PC brings a finished clip or montage: its cover, the video in pieces, and last what it is. */
  async function takeVideo(req, res, path, query) {
    const [, kind, id, what] = /^(clips|montages)(?:\/([1-9]\d{0,5})(?:\/(cover|video))?)?$/.exec(path) ?? [];
    const shelf = shelves[kind];
    if (!shelf) throw new HttpError(404, "not found");
    if (!id && req.method === "GET") return json(res, 200, shelf.list);
    if (!id) throw new HttpError(404, "not found");
    const number = Number(id);
    if (!what && req.method === "DELETE") {
      return (await shelf.remove(number)) ? json(res, 200, { deleted: number }) : json(res, 404, { error: "not found" });
    }
    if (what === "video" && req.method === "GET") return json(res, 200, { size: await shelf.videoSize(number) });
    if (req.method !== "POST") throw new HttpError(404, "not found");
    if (what === "cover") {
      if (!(await shelf.cover(number, await readBody(req, MAX_PIECE)))) throw new HttpError(400, "no picture");
      return json(res, 200, {});
    }
    if (what === "video") return json(res, 200, { size: await shelf.add(number, Number(query.get("at")), await readBody(req, MAX_PIECE)) });
    const about = await readJson(req, MAX_ABOUT);
    if (about?.number !== number) throw new HttpError(400, "wrong number");
    return (await shelf.publish(about)) ? json(res, 200, {}) : json(res, 422, { error: "the video is not what it should be" });
  }

  /** The PC fetches new comments, and brings back who looks into one and what the answer is. */
  async function handComments(req, res, path) {
    if (path === "comments" && req.method === "GET") return json(res, 200, comments.waiting.map(({ id, at, name, text }) => ({ id, at, name, text })));
    if (req.method !== "POST") throw new HttpError(404, "not found");
    const note = (await readJson(req, MAX_STATUS)) ?? {};
    if (path === "comments/taken") {
      await comments.taken(note.ids);
      return json(res, 200, {});
    }
    const [, id, what] = /^comments\/([0-9a-f]{32})\/(agent|reply)$/.exec(path) ?? [];
    const done = what === "agent" ? await comments.assign(id, note.agent) : what === "reply" && (await comments.reply(id, note));
    if (!done) throw new HttpError(404, "no such comment, or no words");
    return json(res, 200, {});
  }

  async function readJson(req, limit) {
    try {
      return JSON.parse((await readBody(req, limit)).toString());
    } catch (error) {
      throw error instanceof HttpError ? error : new HttpError(400, "bad description");
    }
  }

  /** Owner & PC bridge endpoints for montage viewer suggestions (strictly behind PC bearer token). */
  async function handWishes(req, res, path) {
    if (path === "wishes" && req.method === "GET") return json(res, 200, wishes.snapshot());
    const delMatch = /^wishes\/([0-9a-f]{32})$/.exec(path);
    if (delMatch && req.method === "DELETE") {
      return (await wishes.remove(delMatch[1])) ? json(res, 200, { removed: delMatch[1] }) : json(res, 404, { error: "not found" });
    }
    if (req.method !== "POST") throw new HttpError(404, "not found");
    const body = (await readJson(req, MAX_STATUS)) ?? {};
    if (path === "wishes/settings") return json(res, 200, { enabled: await wishes.setEnabled(body.enabled) });
    if (path === "wishes/take") return json(res, 200, await wishes.take(body));
    if (path === "wishes/confirm") {
      if (!Number.isInteger(body.number) || body.number < 1) throw new HttpError(400, "bad montage number");
      return json(res, 200, { ok: await wishes.confirm(body.number, body.ids) });
    }
    if (path === "wishes/release") {
      if (!Number.isInteger(body.number) || body.number < 1) throw new HttpError(400, "bad montage number");
      return json(res, 200, await wishes.release(body.number, body.ids));
    }
    if (path === "wishes/owner") {
      const resOwner = await wishes.addOwner(body);
      return json(res, resOwner.status, resOwner);
    }
    if (path === "wishes/montage-title") {
      if (!Number.isInteger(body.number) || body.number < 1) throw new HttpError(400, "bad montage number");
      await wishes.recordMontageTitle(body.number, body.title, body.ids);
      return json(res, 200, { ok: true });
    }
    const actMatch = /^wishes\/([0-9a-f]{32})\/(remove|clear-name|approve|reject|release)$/.exec(path);
    if (!actMatch) throw new HttpError(404, "not found");
    const [, id, act] = actMatch;
    if (act === "release") {
      if (!Number.isInteger(body.number) || body.number < 1) throw new HttpError(400, "bad montage number");
      const out = await wishes.release(body.number, [id]);
      return out.released.length > 0 ? json(res, 200, { ok: true, ...out }) : json(res, 404, { error: "not found" });
    }
    const ok = act === "remove" ? await wishes.remove(id)
      : act === "clear-name" ? await wishes.clearName(id)
        : await wishes.decidePermanent(id, act === "approve");
    return ok ? json(res, 200, { ok: true }) : json(res, 404, { error: "not found" });
  }

  async function ingest(req, res, path, query) {
    if (!isPc(req.headers.authorization)) throw new HttpError(401, "no");
    if (req.method === "GET" && path === "wanted") return wanted(res, query.get("known") === "1");
    if (/^(?:clips|montages)(?:\/|$)/.test(path)) return takeVideo(req, res, path, query);
    if (path.startsWith("comments")) return handComments(req, res, path);
    if (path === "wishes" || path.startsWith("wishes/")) return handWishes(req, res, path);
    if (req.method !== "POST") throw new HttpError(404, "not found");
    pc.seen = now();
    if (path === "init") {
      const id = query.get("id") ?? "";
      if (!/^\d{1,16}$/.test(id)) throw new HttpError(400, "bad id");
      stream.describe(id, await readBody(req, MAX_PIECE));
      return json(res, 200, {});
    }
    if (path === "segment") {
      const seconds = Number(query.get("seconds"));
      if (!(seconds > 0 && seconds < 30)) throw new HttpError(400, "bad length");
      const data = await readBody(req, MAX_PIECE);
      return stream.add(query.get("init"), seconds, data) ? json(res, 200, forPc()) : json(res, 409, { error: "unknown stream" });
    }
    if (path === "footage") {
      await montages?.setFootage(await readJson(req, MAX_STATUS));
      return json(res, 200, {});
    }
    if (path === "pvp") {
      const added = pvp ? await pvp.add(await readJson(req, MAX_ABOUT)) : 0;
      return json(res, 200, { added, count: pvp?.list.length ?? 0 });
    }
    if (path === "status") {
      const status = await readJson(req, MAX_STATUS);
      pc.show = cleanShow(status?.show);
      pc.shownAt = now();
      return json(res, 200, forPc());
    }
    throw new HttpError(404, "not found");
  }

  function live(res, name) {
    if (name === "index.m3u8") {
      audience.playing();
      if (!stream.playable) throw new HttpError(404, "not on air");
      return send(res, 200, stream.playlist(), { "Content-Type": "application/vnd.apple.mpegurl" });
    }
    const piece = /^(\d{1,12})\.m4s$/.exec(name);
    const init = /^init-(\d{1,16})\.mp4$/.exec(name);
    const data = piece ? stream.piece(Number(piece[1])) : init ? stream.init(init[1]) : null;
    if (!data) throw new HttpError(404, "gone");
    send(res, 200, data, { "Content-Type": piece ? "video/iso.segment" : "video/mp4", "Cache-Control": "private, max-age=60" });
  }

  /** `3` is the page of clip or montage 3, `3.mp4` its video, `3.jpg` its cover. */
  async function video(req, res, shelfName, name) {
    const [, id, kind] = /^([1-9]\d{0,5})(?:\.(mp4|jpg))?$/.exec(name) ?? [];
    const shelf = shelves[shelfName];
    if (!id || (!shelf?.has(Number(id)) && kind)) throw new HttpError(404, "no such video");
    // An old link to a video that made room for newer ones leads to the page, which says so.
    if (!kind) return page(res, shelf?.has(Number(id)) ? 200 : 404, files.get("video.html").body);
    const path = shelf.file(Number(id), kind);
    const { size } = await stat(path);
    const part = range(req.headers.range, size);
    const openEnded = /^bytes=\d+-$/.test((req.headers.range ?? "").trim());
    const headers = { ...HEADERS, "Content-Type": kind === "mp4" ? "video/mp4" : "image/jpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400" };
    if (part === false) {
      res.writeHead(416, { ...headers, "Content-Range": `bytes */${size}` });
      return res.end();
    }
    const from = part ? part.from : 0;
    const to = part ? (kind === "mp4" && openEnded ? Math.min(part.to, from + mp4ChunkBytes - 1) : part.to) : size - 1;
    res.writeHead(part ? 206 : 200, { ...headers, "Content-Length": to - from + 1, ...(part ? { "Content-Range": `bytes ${from}-${to}/${size}` } : {}) });
    if (req.method === "HEAD") return res.end();
    // A viewer who jumps on closes the line in the middle of a file.
    const file = createReadStream(path, { start: from, end: to, highWaterMark: 256 * 1024 });
    res.on("close", () => file.destroy());
    file.on("error", () => res.destroy());
    file.pipe(res);
  }

  async function comment(req, res, viewer) {
    if (req.method !== "POST") {
      return json(res, 200, { revision: comments.revision, comments: comments.list.map(({ id, at, name, text, agent, replies }) => ({ id, at, name, text, agent, replies })) });
    }
    const verdict = await comments.add(viewer, (await readJson(req, MAX_NOTE)) ?? {});
    if (verdict === "too many") throw new HttpError(429, "That is a lot at once. Try again in a few minutes.");
    if (verdict === "empty") throw new HttpError(400, "Write something first.");
    return json(res, 200, {});
  }

  /** A reader waits here for the next message, so it stands in every open window as soon as it is sent. */
  async function talk(req, res, viewer, query) {
    if (req.method === "POST") {
      const verdict = chat.say(viewer, (await readJson(req, MAX_NOTE)) ?? {});
      if (verdict === "too fast") throw new HttpError(429, "Slow down a little.");
      if (verdict === "empty") throw new HttpError(400, "Write something first.");
      return json(res, 200, {});
    }
    const after = Number(query.get("after"));
    if (!Number.isSafeInteger(after) || after < 0) throw new HttpError(400, "bad number");
    if (after === chat.last && query.get("wait") === "1") await chat.next(holdMs, (leave) => res.on("close", leave));
    if (!res.destroyed) json(res, 200, { last: chat.last, messages: chat.since(after, viewer) });
  }

  async function vote(req, res, viewer) {
    const { lane } = (await readJson(req, MAX_NOTE)) ?? {};
    if (lane !== null && !showNow()?.lanes.some((one) => one.id === lane && !one.away)) throw new HttpError(409, "That character is not playing right now.");
    votes.cast(viewer, lane);
    return json(res, 200, ballot(viewer));
  }

  function state(res, query, viewer) {
    const tab = query.get("tab") ?? "";
    if (!/^[\w-]{8,40}$/.test(tab)) throw new HttpError(400, "bad tab");
    if (query.get("leave") === "1") audience.left(tab);
    else audience.watching(tab);
    json(res, 200, { build, phase: phase(), viewers: audience.count, show: showNow(), ...ballot(viewer), comments: comments.revision, chat: chat.last });
  }

  async function route(req, res) {
    const url = new URL(req.url, "http://page");
    if (url.pathname === base) return send(res, 308, "", { Location: `${base}/` });
    if (!url.pathname.startsWith(`${base}/`)) throw new HttpError(404, "not found");
    const path = url.pathname.slice(base.length + 1);
    if (path === "health") return json(res, 200, { ok: true, release });
    if (path.startsWith("ingest/")) return ingest(req, res, path.slice(7), url.searchParams);
    const posts = req.method === "POST";
    if (path === "login") return posts ? login(req, res) : send(res, 303, "", { Location: `${base}/` });
    if (path === "logout" && posts) return send(res, 303, "", { Location: `${base}/`, "Set-Cookie": cookieHeader("", 0) });
    // A closing page says goodbye with a beacon, and that is always a POST.
    if (req.method !== "GET" && req.method !== "HEAD" && !(posts && ["state", "vote", "comments", "chat", "wishes"].includes(path))) throw new HttpError(405, "not allowed");
    if (path.startsWith("assets/")) return file(req, res, path.slice(7));
    const viewer = gate.viewer(cookieOf(req));
    if (path === "") return viewer ? page(res, 200, watchPage) : askPassword(res, 200, "");
    if (!viewer && VIDEO_PAGE.test(path)) return askPassword(res, 401, "", path);
    if (!viewer) throw new HttpError(401, "password needed");
    if (path === "state") return state(res, url.searchParams, viewer);
    if (path === "comments") return comment(req, res, viewer);
    if (path === "wishes.json") return json(res, 200, wishes.snapshot());
    if (path === "wishes" && posts) {
      const result = await wishes.add(viewer, (await readJson(req, MAX_NOTE)) ?? {});
      return json(res, result.status, { ok: result.ok, verdict: result.verdict, reason: result.reason, message: result.message, wish: result.wish ?? null });
    }
    if (path === "chat") return talk(req, res, viewer, url.searchParams);
    if (path === "vote" && posts) return vote(req, res, viewer);
    if (path.startsWith("live/")) return live(res, path.slice(5));
    if (path === "montages.json") {
      const serverWarn = await montages?.serverDiskWarning();
      const diskWarning = [montages?.footage?.diskWarning, serverWarn].filter(Boolean).join(" · ");
      return json(res, 200, { montages: wishes.decorateMontages(montages?.list ?? []), clips: clips?.list ?? [], footage: montages?.footage ?? null, ...(diskWarning && { diskWarning }) });
    }
    if (path === "pvp.json") return json(res, 200, { fights: (pvp?.list ?? []).map(withLiveClip) });
    if (path.startsWith("montages/")) return video(req, res, "montages", path.slice(9));
    if (path.startsWith("clips/")) return video(req, res, "clips", path.slice(6));
    throw new HttpError(404, "not found");
  }

  const server = createServer((req, res) => {
    route(req, res).catch((error) => {
      if (!(error instanceof HttpError) && error.code !== "ECONNRESET") log(error);
      if (res.headersSent || res.destroyed) return res.destroy();
      json(res, error.status ?? 500, { error: error instanceof HttpError ? error.message : "something broke" });
    });
  });
  // Longer than the edge proxy keeps an idle connection, so it never writes into one that is just closing.
  server.keepAliveTimeout = 150_000;
  server.requestTimeout = 0;
  return server;
}
