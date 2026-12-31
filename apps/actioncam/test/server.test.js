import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import { Audience } from "../src/audience.js";
import { Chat } from "../src/chat.js";
import { Comments } from "../src/comments.js";
import { Gate, hashPassword, tokenCheck } from "../src/gate.js";
import { Clips, Montages, range } from "../src/montages.js";
import { PvpLog } from "../src/pvp.js";
import { createCamServer, visitor } from "../src/server.js";
import { Stream } from "../src/stream.js";

const PASSWORD = "Correct-Horse!1";
const TOKEN = "t".repeat(40);
let clock;
let server;
let base;
let passwordHash;
let folder;
const now = () => clock;
const gateOf = (hash, options = {}) => new Gate({ passwordHash: hash, secret: "s".repeat(40), now, ...options });

before(async () => { passwordHash = await hashPassword(PASSWORD); });
beforeEach(async () => {
  clock = 1_000_000;
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = mkdtempSync(join(tmpdir(), "actioncam-"));
  server = createCamServer({
    montages: await new Montages({ folder, mostBytes: 40 }).open(),
    clips: await new Clips({ folder: join(folder, "clips"), mostBytes: 40 }).open(),
    pvp: await new PvpLog({ file: join(folder, "pvp.json") }).open(),
    gate: gateOf(passwordHash), isPc: tokenCheck(createHash("sha256").update(TOKEN).digest("hex")), publicDir: fileURLToPath(new URL("../public", import.meta.url)),
    now, holdMs: 200, tickMs: 5, release: "abc", log: (error) => assert.fail(error),
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}/actioncam`;
});
after(() => { server.close(); server.closeAllConnections(); rmSync(folder, { recursive: true, force: true }); });

const get = (path, options = {}) => fetch(`${base}${path}`, { redirect: "manual", ...options });
const signIn = (password, headers = {}) => get("/login", { method: "POST", body: new URLSearchParams({ password }), headers });
const cookieFrom = (response) => response.headers.get("set-cookie").split(";")[0];
const pc = { authorization: `Bearer ${TOKEN}` };
const upload = (path, body, method = "POST") => get(`/ingest/${path}`, { method, body, headers: pc });
const TAB = "tab-0123456789";

async function putOnAir() {
  await upload("init?id=7", "INIT");
  for (const data of ["one", "two", "three"]) assert.equal((await upload("segment?init=7&seconds=1.00000", data)).status, 200);
}

test("nothing of the show is given out without the password", async () => {
  await putOnAir();
  for (const path of ["/state?tab=" + TAB, "/live/index.m3u8", "/live/0.m4s", "/live/init-7.mp4", "/assets/watch.html"]) {
    assert.ok([401, 404].includes((await get(path)).status), path);
  }
  const door = await get("/");
  const text = await door.text();
  assert.ok(text.includes('name="password"') && !text.includes("<video"));
  assert.equal(door.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal((await get("/live/index.m3u8", { headers: { cookie: `actioncam=9999999999999.abc.${"x".repeat(43)}` } })).status, 401, "a made-up cookie");
});

test("the password opens the page, and the cookie is safe to carry", async () => {
  const wrong = await signIn("correct-horse!1");
  assert.equal(wrong.status, 401);
  assert.match(await wrong.text(), /not the password/);
  const right = await signIn(PASSWORD);
  assert.equal(right.status, 303);
  assert.match(right.headers.get("set-cookie"), /Path=\/actioncam\/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure$/);
  const cookie = cookieFrom(right);
  assert.ok((await (await get("/", { headers: { cookie } })).text()).includes("<video"));
  clock += 31 * 24 * 60 * 60_000;
  assert.ok(!(await (await get("/", { headers: { cookie } })).text()).includes("<video"), "after a month it is asked for again");
});

test("guessing ends after eight tries, for that visitor only", async () => {
  const from = (ip) => ({ "x-forwarded-for": `6.6.6.6, ${ip}` });
  const tries = await Promise.all(Array.from({ length: 8 }, () => signIn("nope", from("1.2.3.4"))));
  assert.ok(tries.every((answer) => answer.status === 401));
  assert.equal((await signIn(PASSWORD, from("1.2.3.4"))).status, 429, "even with the right one");
  assert.equal((await signIn(PASSWORD, from("5.6.7.8"))).status, 303);
  clock += 15 * 60_000;
  assert.equal((await signIn(PASSWORD, from("1.2.3.4"))).status, 303);
});

test("a home's IPv6 addresses count as one visitor", () => {
  const seen = (address) => visitor({ headers: { "x-forwarded-for": address }, socket: {} });
  assert.equal(seen("2a01:4f8:1:2:aaaa::1"), "2a01:4f8:1:2");
  assert.equal(seen("2a01:4f8:1:2:bbbb:1:2:3"), "2a01:4f8:1:2");
  assert.equal(seen("2a01::1"), "2a01:0:0:0");
  assert.equal(seen("10.0.0.1"), "10.0.0.1");
});

test("a new password ends the old sessions", async () => {
  const { value } = gateOf(passwordHash).newSession();
  assert.ok(gateOf(passwordHash).viewer(value));
  assert.ok(!gateOf(await hashPassword("another")).viewer(value));
  assert.throws(() => gateOf("plain"), /malformed/);
});

test("the PC is asked for a picture when the first viewer comes, and told to stop after the last", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  assert.deepEqual(await (await upload("wanted?known=0", undefined, "GET")).json(), { wanted: false, viewers: 0, votes: [], comments: 0 });
  const waiting = upload("wanted?known=0", undefined, "GET");
  await new Promise((done) => setTimeout(done, 30));
  const { build } = await (await get(`/state?tab=${TAB}`, { headers })).json();
  assert.deepEqual(await (await get(`/state?tab=${TAB}`, { headers })).json(), { build, phase: "starting", viewers: 1, show: null, votes: {}, mine: null, comments: 0, chat: 0 });
  assert.deepEqual(await (await waiting).json(), { wanted: true, viewers: 1, votes: [], comments: 0 }, "at once, not after the wait");
  await putOnAir();
  await upload("status", JSON.stringify({ show: { shown: "A", lanes: [{ id: "A", name: "Mage Misha", level: 40, xpHour: 25_000, copperHour: "x", zone: "Winterspring", xpShare: 0.42, hp: 90, mana: 55, dead: false, target: "Yeti (56)", route: "Winterspring 55-58", now: "Killing yetis", next: "Turn in", quest: "Are We There, Yeti?", crownSource: "crown", secret: 1 }, { id: "<b>", name: "no lane" }] } }));
  assert.deepEqual(await (await get(`/state?tab=${TAB}`, { headers })).json(),
    { build, phase: "live", viewers: 1, show: { shown: "A", lanes: [{ id: "A", name: "Mage Misha", level: 40, xpHour: 25_000, copperHour: null }] }, votes: {}, mine: null, comments: 0, chat: 0 });
  clock += 31_000;
  assert.deepEqual(await (await upload("wanted?known=1", undefined, "GET")).json(), { wanted: false, viewers: 0, votes: [], comments: 0 });
  assert.equal((await get("/live/0.m4s", { headers })).status, 404, "nothing is kept");
});

test("a viewer gets the playlist and every piece it names", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  assert.equal((await get("/live/index.m3u8", { headers })).status, 404, "not on air yet");
  await putOnAir();
  const list = await (await get("/live/index.m3u8", { headers })).text();
  assert.equal(list, "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:1\n#EXT-X-INDEPENDENT-SEGMENTS\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-DISCONTINUITY-SEQUENCE:0\n#EXT-X-MAP:URI=\"init-7.mp4\"\n#EXTINF:1.00000,\n0.m4s\n#EXTINF:1.00000,\n1.m4s\n#EXTINF:1.00000,\n2.m4s\n");
  assert.equal(await (await get("/live/init-7.mp4", { headers })).text(), "INIT");
  assert.equal(await (await get("/live/2.m4s", { headers })).text(), "three");
  clock += 9_000;
  assert.equal((await get("/live/index.m3u8", { headers })).status, 404, "an old picture is no live picture");
});

test("only the PC may deliver, and only sensible things", async () => {
  assert.equal((await get("/ingest/init?id=7", { method: "POST", body: "x" })).status, 401);
  assert.equal((await get("/ingest/wanted", { headers: { authorization: "Bearer wrong" } })).status, 401);
  assert.equal((await upload("segment?init=9&seconds=1", "x")).status, 409, "a stream nobody described");
  assert.equal((await upload("init?id=../x", "x")).status, 400);
  assert.equal((await upload("segment?init=7&seconds=-1", "x")).status, 400);
  assert.equal((await upload("status", "{")).status, 400);
  assert.equal((await upload("segment?init=7&seconds=1", Buffer.alloc(6_000_001))).status, 413);
});

test("the page says when the PC is away", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  assert.equal((await (await get(`/state?tab=${TAB}`, { headers })).json()).phase, "offline");
  await upload("wanted?known=1", undefined, "GET");
  assert.equal((await (await get(`/state?tab=${TAB}`, { headers })).json()).phase, "starting");
});

test("health names the release, and foreign paths are nobody's business", async () => {
  assert.deepEqual(await (await get("/health")).json(), { ok: true, release: "abc" });
  assert.equal((await get("")).headers.get("location"), "/actioncam/");
  assert.equal((await fetch(new URL("/other", base))).status, 404);
  assert.equal((await get("/assets/..%2f..%2fpackage.json")).status, 404);
});

test("a change of encoder is marked, also after it has left the list", () => {
  const stream = new Stream({ listed: 2, kept: 3, now });
  stream.describe("1", "A");
  stream.add("1", 1, "a");
  stream.describe("2", "B");
  stream.add("2", 1.6, "b");
  assert.match(stream.playlist(), /TARGETDURATION:2\n[^]*DISCONTINUITY-SEQUENCE:0\n#EXT-X-MAP:URI="init-1.mp4"\n#EXTINF:1.00000,\n0.m4s\n#EXT-X-DISCONTINUITY\n#EXT-X-MAP:URI="init-2.mp4"/);
  stream.add("2", 1, "c");
  assert.match(stream.playlist(), /DISCONTINUITY-SEQUENCE:1\n#EXT-X-MAP:URI="init-2.mp4"\n#EXTINF:1.60000,\n1.m4s\n#EXTINF/);
  stream.add("2", 1, "d");
  assert.match(stream.playlist(), /DISCONTINUITY-SEQUENCE:1\n/);
  assert.equal(stream.init("1"), null);
  stream.add("2", 1, "e");
  assert.match(stream.playlist(), /DISCONTINUITY-SEQUENCE:1\n/);
});

test("viewers are counted by tab, and a phone in full screen still counts", () => {
  const audience = new Audience({ now });
  assert.equal(audience.wanted, false);
  audience.watching("a");
  audience.watching("b");
  assert.equal(audience.count, 2);
  audience.left("a");
  assert.equal(audience.count, 1);
  clock += 16_000;
  audience.playing();
  assert.deepEqual([audience.count, audience.wanted], [1, true]);
  clock += 30_000;
  assert.deepEqual([audience.count, audience.wanted], [0, false]);
});

const sha = (text) => createHash("sha256").update(text).digest("hex");
const COVER = Buffer.from([0xff, 0xd8, 1, 2]);
const aboutOf = (number, video) => JSON.stringify({ number, made: 5, seconds: 600, from: 1, to: 2, bytes: video.length, sha256: sha(video), fights: [{ at: 4.6, clip: 7, name: "Mage Misha", class: "Mage", level: 41, zone: "", beaten: ["level 43 Gnome Rogue"] }] });

async function bring(number, video) {
  assert.equal((await upload(`montages/${number}/cover`, COVER)).status, 200);
  assert.equal((await upload(`montages/${number}/video?at=0`, video)).status, 200);
  return (await upload(`montages/${number}`, aboutOf(number, video))).status;
}

test("a montage arrives in pieces, is checked, and can be watched from any point", async () => {
  const video = "0123456789abcdef";
  await upload("montages/3/cover", COVER);
  assert.deepEqual(await (await upload("montages/3/video?at=0", video.slice(0, 6))).json(), { size: 6 });
  assert.deepEqual(await (await upload("montages/3/video?at=2", "xx")).json(), { size: 6 }, "a piece sent twice changes nothing");
  assert.deepEqual(await (await get("/ingest/montages/3/video", { headers: pc })).json(), { size: 6 }, "where to go on");
  await upload("montages/3/video?at=6", video.slice(6));

  const cookie = cookieFrom(await signIn(PASSWORD));
  assert.equal((await get("/montages/3.mp4", { headers: { cookie } })).status, 404, "not before it is whole");
  assert.equal((await upload("montages/3", aboutOf(3, video))).status, 200);
  assert.equal((await upload("montages/3", aboutOf(3, video))).status, 200, "asked again, as after a broken line");

  for (const path of ["/montages.json", "/montages/3", "/montages/3.mp4", "/montages/3.jpg"]) assert.equal((await get(path)).status, 401, path);
  const list = await (await get("/montages.json", { headers: { cookie } })).json();
  assert.deepEqual(list.montages.map((montage) => [montage.number, montage.fights[0].beaten[0]]), [[3, "level 43 Gnome Rogue"]]);
  assert.match(await (await get("/montages/3", { headers: { cookie } })).text(), /id="film"/);
  const whole = await get("/montages/3.mp4", { headers: { cookie } });
  assert.deepEqual([whole.status, whole.headers.get("content-type"), await whole.text()], [200, "video/mp4", video]);
  const part = await get("/montages/3.mp4", { headers: { cookie, range: "bytes=4-7" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, "bytes 4-7/16", "4567"]);
  assert.equal((await get("/montages/3.mp4", { headers: { cookie, range: "bytes=99-" } })).status, 416);
  assert.equal((await get("/montages/..%2f3.json", { headers: { cookie } })).status, 404);
});

test("a damaged montage is thrown away, and only the PC may bring one", async () => {
  await upload("montages/1/video?at=0", "damaged");
  assert.equal((await upload("montages/1", aboutOf(1, "perfect"))).status, 422);
  assert.deepEqual(await (await get("/ingest/montages/1/video", { headers: pc })).json(), { size: 0 }, "it starts over");
  assert.equal((await upload("montages/1/cover", "text")).status, 400);
  for (const path of ["montages/0/video?at=0", "montages/1/keys", "montages/../../x"]) assert.ok((await upload(path, "x")).status >= 400, path);
  assert.equal((await get("/ingest/montages/1/video?at=0", { method: "POST", body: "x" })).status, 401);
});

test("montages stay however many there are, also after a restart", async () => {
  for (const number of [1, 2, 3]) assert.equal(await bring(number, `${number}`.repeat(15)), 200);
  const again = await new Montages({ folder }).open();
  assert.deepEqual(again.list.map((montage) => montage.number), [3, 2, 1]);
});

test("a disk that is nearly full takes no more pieces, and loses nothing it has", async () => {
  const montages = await new Montages({ folder: join(folder, "full"), freeBytes: async () => 1e9 }).open();
  await assert.rejects(montages.add(1, 0, Buffer.from("piece")), { status: 507 });
  assert.equal(await montages.videoSize(1), 0);
});

const clipOf = (number, video, more = {}) => JSON.stringify({
  number, made: 5, seconds: 24, fought: 9, outcome: "won", lowest: 23, lane: "M-1", name: "Mage Misha", class: "Mage", level: 41, zone: "Feralas",
  beaten: ["level 43 Gnome Rogue"], film: "C:/secret", bytes: video.length, sha256: sha(video), ...more,
});

async function bringClip(number, video, more) {
  await upload(`clips/${number}/cover`, COVER);
  await upload(`clips/${number}/video?at=0`, video);
  return (await upload(`clips/${number}`, clipOf(number, video, more))).status;
}

test("a clip stands beside the montages, has a page of its own, and makes room for newer ones only among clips", async () => {
  assert.equal(await bring(7, "montage seven"), 200);
  assert.equal(await bringClip(7, "clip seven"), 200);
  const cookie = cookieFrom(await signIn(PASSWORD));
  const list = async () => (await get("/montages.json", { headers: { cookie } })).json();
  const { sha256, ...clip } = (await list()).clips[0];
  assert.deepEqual(clip, { number: 7, made: 5, seconds: 24, bytes: 10, fought: 9, outcome: "won", lowest: 23, lane: "M-1", name: "Mage Misha", class: "Mage", level: 41, zone: "Feralas", beaten: ["level 43 Gnome Rogue"] }, "and nothing else the PC may say");
  assert.equal((await list()).montages[0].fights[0].clip, 7);
  assert.equal(await (await get("/clips/7.mp4", { headers: { cookie } })).text(), "clip seven");
  assert.equal(await (await get("/montages/7.mp4", { headers: { cookie } })).text(), "montage seven");
  assert.match(await (await get("/clips/7", { headers: { cookie } })).text(), /id="film"/);
  for (const path of ["/clips/7.mp4", "/clips/7.jpg"]) assert.equal((await get(path)).status, 401, path);
  assert.deepEqual(await (await get("/ingest/clips", { headers: pc })).json().then((all) => all.map(({ number }) => number)), [7]);
  for (const number of [8, 9]) assert.equal(await bringClip(number, `${number}`.repeat(18)), 200);
  assert.deepEqual([(await list()).clips.map(({ number }) => number), (await list()).montages.length], [[9, 8], 1]);
  assert.deepEqual([(await get("/clips/7", { headers: { cookie } })).status, (await get("/clips/7.mp4", { headers: { cookie } })).status], [404, 404]);
  assert.deepEqual((await new Clips({ folder: join(folder, "clips") }).open()).list.map(({ number }) => number), [9, 8], "also after a restart");
});

const DAY = 24 * 3_600_000;

test("a clip goes three days after its fight, and the montage with that fight stays", async () => {
  const today = 1_798_670_000_000;
  clock = today;
  const place = join(folder, "clips");
  const text = (number) => `clip ${number}`;
  assert.equal(await bring(7, "montage seven"), 200);
  // `made` is new everywhere: only the fight's own time counts.
  const fought = { 6: today - 3 * DAY - 1, 7: today - 3 * DAY - 60_000, 8: today - 3 * DAY, 9: today - 1, 10: undefined };
  const clips = await new Clips({ folder: place, now }).open();
  for (const [number, at] of Object.entries(fought)) {
    await clips.cover(Number(number), Buffer.from(COVER));
    await clips.add(Number(number), 0, Buffer.from(text(number)));
    assert.equal(await clips.publish(JSON.parse(clipOf(Number(number), text(number), { fought: at, made: today }))), true);
  }
  assert.deepEqual(await clips.expire(), { deleted: [7, 6], strays: 0, unclear: [10] });
  assert.deepEqual(clips.list.map(({ number }) => number), [10, 9, 8]);
  assert.deepEqual(readdirSync(place).sort(), ["10", "8", "9"].flatMap((id) => ["jpg", "json", "mp4"].map((kind) => `${id}.${kind}`)));
  assert.deepEqual((await new Montages({ folder }).open()).list.map(({ number }) => number), [7]);
  assert.ok(existsSync(join(folder, "7.mp4")) && existsSync(join(folder, "7.jpg")));
  assert.deepEqual((await clips.expire()).deleted, [], "and it is done once");
});

test("what an interrupted upload or deletion left goes after three days, and nothing else", async () => {
  const place = join(folder, "clips");
  const clips = await new Clips({ folder: place, now: Date.now }).open();
  const old = new Date(Date.now() - 3 * DAY - 60_000);
  for (const name of ["4.part", "4.jpg", "5.json", "notes.txt", "footage.json", "6.part"]) writeFileSync(join(place, name), "x");
  for (const name of ["4.part", "4.jpg", "5.json", "notes.txt", "footage.json"]) utimesSync(join(place, name), old, old);
  assert.deepEqual(await clips.expire(), { deleted: [], strays: 3, unclear: [] });
  assert.deepEqual(readdirSync(place).sort(), ["6.part", "footage.json", "notes.txt"]);
});

test("the fight log links only to clips that are there", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  assert.equal(await bringClip(5, "clip five"), 200);
  const row = (clip) => ({ id: `B:won:${clip}`, fought: clip, lane: "B", name: "Mage Misha", outcome: "won", opponent: "level 31 Dwarf Warrior", clip });
  await upload("pvp", JSON.stringify([row(4), row(5), row(6)]));
  const { fights } = await (await get("/pvp.json", { headers: { cookie } })).json();
  assert.deepEqual(fights.map(({ clip, clipReason }) => [clip, clipReason]), [[null, "Waiting for the clip…"], [5, undefined], [null, "Clip no longer kept"]]);
});

test("a shared link asks for the password and then leads to its video, and nowhere else", async () => {
  const door = await get("/clips/7");
  const text = await door.text();
  assert.ok(door.status === 401 && text.includes('name="password"') && text.includes('name="next" value="clips/7"') && !text.includes("<video"));
  assert.ok(text.includes('href="/actioncam/assets/cam.css"') && text.includes('action="/actioncam/login"'), "it stands one folder deeper than the front page");
  const enter = (password, next) => get("/login", { method: "POST", body: new URLSearchParams({ password, next }) });
  assert.match(await (await enter("wrong", "clips/7")).text(), /name="next" value="clips\/7"/, "a wrong password does not lose the way");
  assert.equal((await enter(PASSWORD, "clips/7")).headers.get("location"), "/actioncam/clips/7");
  for (const next of ["//example.com", "https://example.com", 'clips/7"><script>', "logout", ""]) assert.equal((await enter(PASSWORD, next)).headers.get("location"), "/actioncam/", next);
});

test("viewers see how far the next montage is", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  assert.equal((await (await get("/montages.json", { headers: { cookie } })).json()).footage, null);
  assert.equal((await upload("footage", JSON.stringify({ seconds: 130, fights: 3, wanted: 180, path: "C:/secret" }))).status, 200);
  assert.deepEqual((await (await get("/montages.json", { headers: { cookie } })).json()).footage, { seconds: 130, fights: 3, wanted: 180 });
  assert.deepEqual((await new Montages({ folder }).open()).footage, { seconds: 130, fights: 3, wanted: 180 }, "also after a restart");
});

test("parts of a file are understood as browsers ask for them", () => {
  assert.deepEqual([range("bytes=0-", 10), range("bytes=2-5", 10), range("bytes=-3", 10), range("bytes=5-99", 10)], [{ from: 0, to: 9 }, { from: 2, to: 5 }, { from: 7, to: 9 }, { from: 5, to: 9 }]);
  assert.deepEqual([range(undefined, 10), range("bytes=-", 10), range("bytes=1-2,4-5", 10)], [null, null, null]);
  assert.deepEqual([range("bytes=10-", 10), range("bytes=5-2", 10)], [false, false]);
});

const post = (path, value, cookie) => get(path, { method: "POST", body: JSON.stringify(value), headers: { cookie } });
const showOf = (...ids) => upload("status", JSON.stringify({ show: { shown: ids[0], lanes: ids.map((id) => ({ id, name: `Hero ${id}`, level: 5 })) } }));

test("one vote a browser: it moves, is taken back, and ends by itself", async () => {
  const [sam, alex] = [cookieFrom(await signIn(PASSWORD)), cookieFrom(await signIn(PASSWORD))];
  assert.equal((await post("/vote", { lane: "B" }, "")).status, 401);
  assert.equal((await post("/vote", { lane: "B" }, sam)).status, 409, "nobody plays yet");
  await showOf("A", "B", "BR-1");
  assert.equal((await post("/vote", { lane: "Z" }, sam)).status, 409);
  assert.equal((await post("/vote", {}, sam)).status, 409);
  assert.deepEqual(await (await post("/vote", { lane: "B" }, sam)).json(), { votes: { B: 1 }, mine: { lane: "B", leftMs: 180_000 } });
  clock += 10_000;
  await post("/vote", { lane: "B" }, sam);
  await showOf("A", "B", "BR-1");
  await post("/vote", { lane: "B" }, alex);
  assert.deepEqual((await (await showOf("A", "B", "BR-1")).json()).votes, [{ lane: "B", count: 2, ageMs: 10_000, leftMs: 180_000 }], "pressing again gains no time");
  clock += 1_000;
  await post("/vote", { lane: "BR-1" }, sam);
  assert.deepEqual((await (await upload("wanted?known=1", undefined, "GET")).json()).votes.map(({ lane, count }) => [lane, count]), [["B", 1], ["BR-1", 1]], "the older vote first");
  assert.deepEqual((await (await post("/vote", { lane: null }, sam)).json()), { votes: { B: 1 }, mine: null });
  clock += 180_000;
  assert.deepEqual((await (await showOf("A", "B")).json()).votes, []);
});

test("a lane that is not playing stays in the list, without a vote", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  await upload("status", JSON.stringify({ show: { shown: "A", lanes: [{ id: "A", name: "Hero A", level: 5 }, { id: "F-1", name: "Lane F-1", level: 0, away: "offline" }] } }));
  const { show } = await (await get("/state?tab=12345678", { headers: { cookie } })).json();
  assert.deepEqual(show.lanes.map(({ id, name, away }) => [id, name, away]), [["A", "Hero A", undefined], ["F-1", "Lane F-1", "offline"]]);
  assert.equal((await post("/vote", { lane: "F-1" }, cookie)).status, 409);
});

test("a comment reaches the PC once, and the agent's name and answer come back", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  assert.equal((await post("/comments", { text: "hi" }, "")).status, 401);
  assert.equal((await get("/comments")).status, 401);
  assert.equal((await post("/comments", { name: "Sam", text: " \n " }, cookie)).status, 400);
  assert.equal((await post("/comments", { name: "  Sam\u202e\n of   Brill and a very long rest", text: "Why is he\r\nfishing?\u0007\n\n\n\nStill." }, cookie)).status, 200);
  assert.equal((await (await showOf("A")).json()).comments, 1);
  const [waiting] = await (await upload("comments", undefined, "GET")).json();
  assert.deepEqual([waiting.name, waiting.text], ["Sam of Brill and a very", "Why is he\nfishing?\n\nStill."]);
  await upload("comments/taken", JSON.stringify({ ids: [waiting.id] }));
  assert.deepEqual(await (await upload("comments", undefined, "GET")).json(), []);

  assert.equal((await upload(`comments/${waiting.id}/agent`, JSON.stringify({ agent: "Moss Lantern" }))).status, 200);
  assert.equal((await upload(`comments/${waiting.id}/reply`, JSON.stringify({ text: "" }))).status, 404);
  assert.equal((await upload(`comments/${"0".repeat(32)}/reply`, JSON.stringify({ text: "x" }))).status, 404);
  assert.equal((await upload(`comments/${waiting.id}/reply`, JSON.stringify({ text: "He levels it." }))).status, 200);
  assert.equal((await get(`/ingest/comments/${waiting.id}/reply`, { method: "POST", body: '{"text":"x"}', headers: { cookie } })).status, 401, "a viewer cannot answer as an agent");
  const { revision, comments } = await (await get("/comments", { headers: { cookie } })).json();
  assert.deepEqual([comments[0].agent, comments[0].replies.map(({ by, text }) => [by, text])], ["Moss Lantern", [["Moss Lantern", "He levels it."]]]);
  assert.equal((await (await get(`/state?tab=${TAB}`, { headers: { cookie } })).json()).comments, revision);
});

test("nobody floods the agents", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  const codes = [];
  for (let i = 0; i < 7; i += 1) codes.push((await post("/comments", { text: `${i}` }, cookie)).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 200, 429]);
  assert.equal((await post("/comments", { text: "5" }, cookie)).status, 200, "a second try after a broken line");
  assert.equal((await (await get("/comments", { headers: { cookie } })).json()).comments.length, 6, "is not a second comment");
  assert.equal((await post("/comments", { text: "me too" }, cookieFrom(await signIn(PASSWORD)))).status, 200, "somebody else may still write");
  clock += 11 * 60_000;
  assert.equal((await post("/comments", { text: "later" }, cookie)).status, 200);
  assert.equal((await post("/comments", { text: "x".repeat(9_000) }, cookie)).status, 413);
});

test("comments survive a restart, and a damaged file does not stop the page", async () => {
  const file = join(folder, "comments.json");
  const before = await new Comments({ file, now }).open();
  await Promise.all([before.add("a", { name: "Sam", text: "one" }), before.add("a", { name: "", text: "two" })]);
  const after = await new Comments({ file, now }).open();
  assert.deepEqual(after.list.map(({ name, text }) => [name, text]), [["Sam", "one"], ["Somebody", "two"]]);
  assert.equal(after.waiting.length, 2);
  writeFileSync(file, "{");
  assert.deepEqual((await new Comments({ file, now }).open()).list, []);
  assert.ok(readdirSync(folder).includes("comments.json.broken"));
});

const talk = async (cookie, query) => (await get(`/chat?${query}`, { headers: { cookie } })).json();

test("viewers talk with each other: a waiting window hears a message at once", async () => {
  const [sam, alex] = [cookieFrom(await signIn(PASSWORD)), cookieFrom(await signIn(PASSWORD))];
  assert.equal((await get("/chat?after=0")).status, 401);
  assert.equal((await post("/chat", { text: "hi" }, "")).status, 401);
  assert.deepEqual(await talk(alex, "after=0"), { last: 0, messages: [] });
  const waiting = talk(alex, "after=0&wait=1");
  await new Promise((done) => setTimeout(done, 30));
  const began = Date.now();
  assert.equal((await post("/chat", { name: "Sam", text: " Go \n Misha! \u{1F469}\u200d\u{1F680}\u202e", key: "k1" }, sam)).status, 200);
  const { last, messages: [message] } = await waiting;
  assert.ok(Date.now() - began < 150, "not after the wait");
  assert.deepEqual([last, message.id, message.name, message.text, message.own], [1, 1, "Sam", "Go Misha! \u{1F469}\u200d\u{1F680}", false]);
  assert.deepEqual(Object.keys(message).sort(), ["at", "colour", "id", "name", "own", "text"], "nothing tells whose session it is");
  const [own] = (await talk(sam, "after=0")).messages;
  assert.deepEqual([own.own, own.colour], [true, message.colour]);
  assert.deepEqual(await talk(alex, "after=1&wait=1"), { last: 1, messages: [] }, "and an empty answer after the wait");
  assert.equal((await talk(alex, "after=99")).messages.length, 1, "a number from before a lost file gets everything");
  assert.equal((await (await get(`/state?tab=${TAB}`, { headers: { cookie: alex } })).json()).chat, 1);
  for (const bad of ["after=-1", "after=x", "after=1.5"]) assert.equal((await get(`/chat?${bad}`, { headers: { cookie: alex } })).status, 400, bad);
});

test("the chat takes a burst, no flood, and no message twice", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  const codes = [];
  for (let i = 0; i < 6; i += 1) codes.push((await post("/chat", { text: `${i}`, key: `${i}` }, cookie)).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  assert.equal((await post("/chat", { text: "4", key: "4" }, cookie)).status, 200, "the answer to the first try got lost");
  assert.equal((await talk(cookie, "after=0")).last, 5);
  clock += 8_000;
  assert.equal((await post("/chat", { text: "4", key: "9" }, cookie)).status, 200, "the same word again is fine");
  assert.equal((await post("/chat", { text: " " }, cookie)).status, 400);
  assert.equal((await (await showOf("A")).json()).comments, 0, "the PC hears nothing of it");
});

test("the chat survives a restart, keeps the newest and forgets after a week", async () => {
  const file = join(folder, "chat.json");
  const before = new Chat({ file, now });
  for (let i = 1; i <= 210; i += 1) { clock += 2_000; before.say("sam", { name: "Sam", text: `${i}` }); }
  await before.save();
  const after = await new Chat({ file, now }).open();
  const messages = after.since(0, "sam");
  assert.deepEqual([after.last, messages.length, messages[0].text, messages.at(-1).own], [210, 200, "11", true]);
  after.say("alex", { text: "x".repeat(299) + "\u{1F600}" });
  assert.deepEqual([after.last, after.since(210, "sam")[0].text.length], [211, 299], "no half signs");
  clock += 8 * 24 * 60 * 60_000;
  assert.deepEqual(after.since(0, "sam"), []);
});

test("pvp fight log requires auth, deduplicates, merges clip links, and survives restart", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  assert.equal((await get("/pvp.json")).status, 401);
  assert.equal((await get("/ingest/pvp", { method: "POST", body: "[]" })).status, 401);
  const fights = [
    { id: "B:won:1798473444119", fought: 1798473444119, lane: "B", name: "Dæmon Kevin", class: "Warlock", level: 31, zone: "Stonetalon Mountains", outcome: "won", opponent: "level 31 Dwarf Warrior", partPct: 113, clip: null, clipReason: "Rendering clip…" },
    { id: "B:lost:1798464434886", fought: 1798464434886, lane: "B", name: "Dæmon Kevin", class: "Warlock", level: 30, zone: "Thousand Needles", outcome: "lost", opponent: "level 31 player", partPct: null, clip: null, clipReason: "Not saved: our character fell" },
    { id: "bad", fought: 0, outcome: "tie" },
  ];
  const posted = await upload("pvp", JSON.stringify(fights));
  assert.equal(posted.status, 200);
  assert.deepEqual(await posted.json(), { added: 2, count: 2 });
  assert.equal(await bringClip(9, "clip nine"), 200);
  // Upsert attaches clip number without losing partPct, and clears clipReason automatically.
  const updated = await upload("pvp", JSON.stringify([{ ...fights[0], partPct: null, clip: 9 }]));
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), { added: 1, count: 2 });
  const answer = await (await get("/pvp.json", { headers: { cookie } })).json();
  assert.deepEqual(answer.fights.map((f) => [f.id, f.outcome, f.partPct, f.clip, f.clipReason ?? null]), [
    ["B:won:1798473444119", "won", 113, 9, null],
    ["B:lost:1798464434886", "lost", null, null, "Not saved: our character fell"],
  ]);
  const reopened = await new PvpLog({ file: join(folder, "pvp.json") }).open();
  assert.equal(reopened.list.length, 2);
});

test("static assets negotiate br/gzip compression, cache hls.js, and honor encoding-specific ETags", async () => {
  const plain = await get("/assets/hls.light.min.js", { headers: { "accept-encoding": "identity" } });
  assert.equal(plain.status, 200);
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.equal(plain.headers.get("vary"), "Accept-Encoding");
  assert.equal(plain.headers.get("cache-control"), "public, max-age=604800");
  const plainLen = Number(plain.headers.get("content-length"));

  const gz = await get("/assets/hls.light.min.js", { headers: { "accept-encoding": "gzip" } });
  assert.equal(gz.status, 200);
  assert.equal(gz.headers.get("content-encoding"), "gzip");
  assert.ok(Number(gz.headers.get("content-length")) < plainLen / 2, "gzip shrinks hls.js by >2x");

  const br = await get("/assets/hls.light.min.js", { headers: { "accept-encoding": "gzip, br" } });
  assert.equal(br.status, 200);
  assert.equal(br.headers.get("content-encoding"), "br");
  assert.ok(Number(br.headers.get("content-length")) < Number(gz.headers.get("content-length")), "brotli beats gzip");
  const etag = br.headers.get("etag");
  assert.notEqual(etag, plain.headers.get("etag"));
  const notMod = await get("/assets/hls.light.min.js", { headers: { "accept-encoding": "br", "if-none-match": etag } });
  assert.equal(notMod.status, 304);
});

test("class, race and combat of a lane reach the page, and its other figures stay with the picture", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  await upload("status", JSON.stringify({
    show: {
      shown: "E",
      lanes: [{ id: "E", name: "Druid Enok", level: 23, class: "Druid", race: "Night Elf", combat: true, headline: "Fighting Razormane Warfrenzy", now: "1 more item", next: "Hand in Weapons of Choice", quest: "Weapons of Choice (24)", route: "The Barrens (20-24)", xpHour: 14386, copperHour: 3904, hp: 78, mana: 100, crownSource: "crown" }],
    },
  }));
  const state = await (await get(`/state?tab=${TAB}`, { headers })).json();
  assert.equal(state.show.lanes[0].class, "Druid");
  assert.equal(state.show.lanes[0].race, "Night Elf");
  const icons = await get("/assets/faces.webp", { headers });
  assert.deepEqual([icons.status, icons.headers.get("content-type")], [200, "image/webp"]);
  assert.equal(state.show.lanes[0].combat, true);
  assert.deepEqual(Object.keys(state.show.lanes[0]), ["id", "name", "level", "xpHour", "copperHour", "class", "race", "combat"]);
});

test("an open page learns that the site changed, and a restart alone changes nothing", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  const buildAt = async (publicDir) => {
    const other = createCamServer({ gate: gateOf(passwordHash), isPc: () => false, publicDir, now });
    await new Promise((done) => other.listen(0, "127.0.0.1", done));
    const root = `http://127.0.0.1:${other.address().port}/actioncam`;
    const { build } = await (await fetch(`${root}/state?tab=${TAB}`, { headers })).json();
    const page = await (await fetch(`${root}/`, { headers })).text();
    other.close();
    other.closeAllConnections();
    assert.match(build, /^[\w-]{16}$/);
    assert.ok(page.includes(`<meta name="build" content="${build}">`), "the page knows which one it is");
    return build;
  };
  const site = fileURLToPath(new URL("../public", import.meta.url));
  const changed = join(folder, "site");
  cpSync(site, changed, { recursive: true });
  assert.equal(await buildAt(changed), await buildAt(site));
  appendFileSync(join(changed, "cam.css"), "\n/* new */\n");
  assert.notEqual(await buildAt(changed), await buildAt(site));
});

test("open-ended MP4 byte ranges are capped into bounded 206 chunks while full downloads stay intact", async () => {
  const payload = "abcdefghij0123456789";
  assert.equal(await bring(4, payload), 200);
  const cookie = cookieFrom(await signIn(PASSWORD));
  const chunked = createCamServer({ gate: gateOf(passwordHash), isPc: () => false, publicDir: fileURLToPath(new URL("../public", import.meta.url)), montages: await new Montages({ folder }).open(), mp4ChunkBytes: 6, now });
  await new Promise((done) => chunked.listen(0, "127.0.0.1", done));
  const root = `http://127.0.0.1:${chunked.address().port}/actioncam`;
  try {
    const first = await fetch(`${root}/montages/4.mp4`, { headers: { cookie, range: "bytes=0-" } });
    assert.deepEqual([first.status, first.headers.get("content-range"), await first.text()], [206, "bytes 0-5/20", "abcdef"]);
    const next = await fetch(`${root}/montages/4.mp4`, { headers: { cookie, range: "bytes=6-" } });
    assert.deepEqual([next.status, next.headers.get("content-range"), await next.text()], [206, "bytes 6-11/20", "ghij01"]);
    const explicit = await fetch(`${root}/montages/4.mp4`, { headers: { cookie, range: "bytes=0-9" } });
    assert.deepEqual([explicit.status, explicit.headers.get("content-range"), await explicit.text()], [206, "bytes 0-9/20", "abcdefghij"]);
    const full = await fetch(`${root}/montages/4.mp4`, { headers: { cookie } });
    assert.deepEqual([full.status, await full.text()], [200, payload]);
  } finally {
    chunked.close();
    chunked.closeAllConnections();
  }
});

test("per-lane bot build and auto-update state reach the password-gated page, and no public release route exists", async () => {
  assert.equal((await get("/releases/latest.json")).status, 401);
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  await upload("status", JSON.stringify({ show: { shown: "A", lanes: [{ id: "A", name: "Mage Misha", level: 56, xpHour: 45000, copperHour: 2000, build: "b233", updateState: "waiting for a safe moment", updateDetail: "in combat" }] } }));
  const state = await (await get(`/state?tab=${TAB}`, { headers })).json();
  assert.deepEqual([state.show.lanes[0].build, state.show.lanes[0].updateState, state.show.lanes[0].updateDetail], ["b233", "waiting for a safe moment", "in combat"]);
});

test("live PvP flags reach the page and PC ingest can delete retired montages", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  await upload("status", JSON.stringify({
    show: {
      shown: "B",
      lanes: [
        { id: "B", name: "Dæmon Kevin", level: 34, combat: true, pvp: true, pvpEnemy: "level 34 Human" },
        { id: "A", name: "Mage Misha", level: 56, combat: false, pvp: false },
      ],
    },
  }));
  const state = await (await get(`/state?tab=${TAB}`, { headers: { cookie } })).json();
  assert.deepEqual([state.show.lanes[0].pvp, state.show.lanes[0].pvpEnemy], [true, "level 34 Human"]);
  assert.equal(state.show.lanes[1].pvp, undefined);

  assert.equal(await bring(7, "silent-old-montage"), 200);
  assert.equal((await get("/ingest/montages/7", { method: "DELETE" })).status, 401);
  assert.equal((await upload("montages/7", undefined, "DELETE")).status, 200);
  assert.equal((await upload("montages/7", undefined, "DELETE")).status, 404);
  assert.equal((await get("/montages/7.mp4", { headers: { cookie } })).status, 404);
  const { montages } = await (await get("/montages.json", { headers: { cookie } })).json();
  assert.ok(!montages.some((m) => m.number === 7));
});

test("structured 4-row character plan, change history, and buildReason reach the page", async () => {
  const cookie = cookieFrom(await signIn(PASSWORD));
  await upload("status", JSON.stringify({
    show: {
      shown: "B",
      lanes: [
        {
          id: "B",
          name: "Dæmon Kevin",
          class: "Warlock",
          level: 34,
          quests: "24 active",
          objectives: "18 / 92",
          build: "v234",
          plan: {
            route: "Stranglethorn Vale (30-34)",
            why: "Best XP route for the next hour (~18,500 XP/h)",
            why_code: "best round",
            last: { action: "Turn in", quest_id: 897, title: "The Harvester", place: "The Barrens", progress: "+1,550 XP", status: "done" },
            now: { action: "Kill", quest_id: 893, title: "Weapons of Choice", place: "Stranglethorn Vale", progress: "8/10", status: "now" },
            next: [
              { action: "Accept", quest_id: 903, title: "Prowlers of the Barrens", place: "The Barrens", progress: "", status: "next" },
              { action: "", title: "Not decided yet", place: "", progress: "", status: "unknown" },
            ],
            more: [{ action: "Turn in", quest_id: 905, title: "The Angry Scytheclaws", place: "The Barrens", progress: "Ready", status: "then" }],
            changes: [{ at_ms: 1798495590000, tag: "skip", what: "Lost in Battle", reason: "set aside after 3 deaths" }],
          },
        },
        {
          id: "M-1",
          name: "Sable Ashlock",
          class: "Rogue",
          level: 15,
          buildReason: "No version reported — remote sender is older than action-cam-sender-10",
        },
      ],
    },
  }));
  const state = await (await get(`/state?tab=${TAB}`, { headers: { cookie } })).json();
  const b = state.show.lanes.find((l) => l.id === "B");
  assert.equal(b.plan.route, "Stranglethorn Vale (30-34)");
  assert.equal(b.plan.whyCode, "best round");
  assert.equal(b.plan.last.status, "done");
  assert.equal(b.plan.now.progress, "8/10");
  assert.equal(b.plan.next.length, 2);
  assert.equal(b.plan.next[1].title, "Not decided yet");
  assert.equal(b.plan.more.length, 1);
  assert.equal(b.plan.changes[0].tag, "skip");
  const m1 = state.show.lanes.find((l) => l.id === "M-1");
  assert.match(m1.buildReason, /action-cam-sender-10/);
});

test("candidate clips stay past three days until a solo montage uses them, while non-candidates and surplus expire", async () => {
  const today = 1_798_900_000_000;
  clock = today;
  const montages = await new Montages({ folder: join(folder, "solo-m"), freeBytes: async () => 50e9 }).open();
  const clips = await new Clips({ folder: join(folder, "solo-c"), montages, now, mostBytes: 1e9 }).open();

  const putClip = async (num, extra = {}) => {
    const body = `clip-${num}`;
    await clips.cover(num, Buffer.from(COVER));
    await clips.add(num, 0, Buffer.from(body));
    assert.equal(await clips.publish(JSON.parse(clipOf(num, body, { fought: today - 5 * DAY, made: today, ...extra }))), true);
  };
  const putMontage = async (num, extra = {}) => {
    const body = `montage-${num}`;
    await montages.cover(num, Buffer.from(COVER));
    await montages.add(num, 0, Buffer.from(body));
    assert.equal(await montages.publish({
      number: num, made: today, seconds: 340, from: 1, to: 2, bytes: body.length, sha256: sha(body),
      fights: [{ at: 10, clip: 1, name: "Mage Misha", class: "Mage", level: 55, zone: "Felwood", beaten: ["level 55 Rogue"] }],
      ...extra,
    }), true);
  };

  // Clip 1: qualifying win used in an OLD SHARED montage (no `character`) -> still protected!
  await putClip(1, { level: 55, beaten: ["level 55 Rogue"] });
  // Clip 2: qualifying win not yet in any montage -> protected!
  await putClip(2, { level: 55, beaten: ["level 54 Mage"] });
  // Clip 3: loss -> NOT a candidate, expires at 3 days!
  await putClip(3, { outcome: "lost", level: 55, beaten: ["level 55 Priest"] });
  // Clip 4: low-level stomp (-8) -> NOT a candidate, expires at 3 days!
  await putClip(4, { level: 55, beaten: ["level 47 Warrior"] });
  // Clip 5: qualifying win marked as surplus by the bridge -> expires at 3 days!
  await putClip(5, { level: 55, beaten: ["level 55 Druid"] });

  await putMontage(1); // old shared montage (no character)
  await montages.setFootage({
    seconds: 120, fights: 2, wanted: 300,
    characters: [{ name: "Mage Misha", class: "Mage", lane: "A", seconds: 120, wanted: 300, fights: 2, missingSeconds: 180 }],
    surplus: [5],
  });

  const firstSweep = await clips.expire();
  assert.deepEqual(firstSweep.deleted.sort((a, b) => a - b), [3, 4, 5], "losses, stomps and surplus expire; waiting candidates and old-shared clips stay");
  assert.deepEqual(clips.list.map((c) => c.number), [2, 1]);

  // Now publish a SOLO montage for Mage Misha using clip 1 (with Marlow's title + wishes metadata preserved)
  const wishId = "ab".repeat(16);
  await putMontage(8, { character: "Mage Misha", part: 1, class: "Mage", lane: "A", finale: true, title: "Frostbite", wishes: [wishId, "bad-id"] });
  const solo = montages.list.find((m) => m.number === 8);
  assert.deepEqual([solo.character, solo.part, solo.class, solo.lane, solo.finale, solo.title, solo.wishes], ["Mage Misha", 1, "Mage", "A", true, "Frostbite", [wishId]]);
  const shared = montages.list.find((m) => m.number === 1);
  assert.equal(shared.character, undefined, "old shared montage keeps character absent");

  const secondSweep = await clips.expire();
  assert.deepEqual(secondSweep.deleted, [1], "clip 1 expires once its solo montage is published; clip 2 still waits");
  assert.deepEqual(clips.list.map((c) => c.number), [2]);
});

test("server reports disk warning when free space drops below threshold", async () => {
  const tight = await new Montages({ folder: join(folder, "tight"), freeBytes: async () => 8e9 }).open();
  const warn = await tight.serverDiskWarning();
  assert.match(warn, /8\.0 GB free/);
  const roomy = await new Montages({ folder: join(folder, "roomy"), freeBytes: async () => 80e9 }).open();
  assert.equal(await roomy.serverDiskWarning(), "");
});
