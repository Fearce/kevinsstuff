import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const PUBLIC = join(import.meta.dirname, "..", "public");

test("watch.html includes the 1-60 leveling pace section and script", () => {
  const html = readFileSync(join(PUBLIC, "watch.html"), "utf8");
  assert.match(html, /<script src="assets\/pace\.js" defer><\/script>/);
  assert.match(html, /<section class="videos pace-panel" id="pace"/);
});

test("pace.js includes all nine WoW classes with the verified PACE-REPORT numbers", () => {
  const src = readFileSync(join(PUBLIC, "pace.js"), "utf8");
  for (const cls of ["Mage", "Druid", "Warlock", "Rogue", "Paladin", "Warrior", "Priest", "Hunter", "Shaman"]) {
    assert.match(src, new RegExp(`name: "${cls}"`), `missing ${cls}`);
  }
  assert.match(src, /liveH: 150/);
  assert.match(src, /liveH: 158/);
  assert.match(src, /liveH: 169/);
  assert.match(src, /liveH: 184/);
  assert.match(src, /liveH: 192/);
  assert.match(src, /liveH: 200/);
  assert.match(src, /liveH: 213/);
  assert.match(src, /const TARGET_H = 200/);
});
