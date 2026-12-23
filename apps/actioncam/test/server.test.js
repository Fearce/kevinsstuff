import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import { Audience } from "../src/audience.js";
import { Gate, hashPassword, tokenCheck } from "../src/gate.js";
import { createCamServer, visitor } from "../src/server.js";
import { Stream } from "../src/stream.js";

const PASSWORD = "Correct-Horse!1";
const TOKEN = "t".repeat(40);
let clock;
let server;
let base;
let passwordHash;
const now = () => clock;
const gateOf = (hash, options = {}) => new Gate({ passwordHash: hash, secret: "s".repeat(40), now, ...options });

before(async () => { passwordHash = await hashPassword(PASSWORD); });
beforeEach(async () => {
  clock = 1_000_000;
  if (server) await new Promise((done) => { server.close(done); server.closeAllConnections(); });
  server = createCamServer({
    gate: gateOf(passwordHash), isPc: tokenCheck(createHash("sha256").update(TOKEN).digest("hex")), publicDir: fileURLToPath(new URL("../public", import.meta.url)),
    now, holdMs: 200, tickMs: 5, release: "abc", log: (error) => assert.fail(error),
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}/actioncam`;
});
after(() => { server.close(); server.closeAllConnections(); });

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
  assert.ok(gateOf(passwordHash).knows(value));
  assert.ok(!gateOf(await hashPassword("another")).knows(value));
  assert.throws(() => gateOf("plain"), /malformed/);
});

test("the PC is asked for a picture when the first viewer comes, and told to stop after the last", async () => {
  const headers = { cookie: cookieFrom(await signIn(PASSWORD)) };
  assert.deepEqual(await (await upload("wanted?known=0", undefined, "GET")).json(), { wanted: false, viewers: 0 });
  const waiting = upload("wanted?known=0", undefined, "GET");
  await new Promise((done) => setTimeout(done, 30));
  assert.deepEqual(await (await get(`/state?tab=${TAB}`, { headers })).json(), { phase: "starting", viewers: 1, show: null });
  assert.deepEqual(await (await waiting).json(), { wanted: true, viewers: 1 }, "at once, not after the wait");
  await putOnAir();
  await upload("status", JSON.stringify({ show: { lanes: [{ name: "Mage Misha", level: 40, xpHour: 25_000, copperHour: "x", secret: 1 }] } }));
  assert.deepEqual(await (await get(`/state?tab=${TAB}`, { headers })).json(),
    { phase: "live", viewers: 1, show: { lanes: [{ name: "Mage Misha", level: 40, xpHour: 25_000, copperHour: null }] } });
  clock += 31_000;
  assert.deepEqual(await (await upload("wanted?known=1", undefined, "GET")).json(), { wanted: false, viewers: 0 });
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
