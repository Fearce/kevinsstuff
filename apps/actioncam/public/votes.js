"use strict";
/** The lanes with who is playing now, and the viewers' votes for the next one. `cam.js` hands it every state of the show. */
(() => {
  const at = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const short = (value) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value)));
  const clock = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  function coins(copper) {
    const all = Math.abs(Math.round(copper));
    const sign = copper < 0 ? "-" : "";
    return all >= 10_000 ? `${sign}${Math.floor(all / 10_000)}g ${Math.floor(all / 100) % 100}s` : all >= 100 ? `${sign}${Math.floor(all / 100)}s` : `${sign}${all}c`;
  }

  /** The icons in `faces.webp`, in their order from the left. */
  const FACES = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid",
    "human", "dwarf", "nightelf", "gnome", "draenei", "orc", "undead", "tauren", "troll", "bloodelf", "skyborne"];
  const plain = (word) => (word ?? "").toLowerCase().replace(/[^a-z]/g, "");

  /** Race or class as its icon; the word is its tooltip and what a screen reader says. Unknown means no icon. */
  function face(node, word) {
    const place = FACES.indexOf(plain(word));
    node.hidden = place < 0;
    if (place < 0 || node.title === word) return;
    node.title = word;
    node.setAttribute("aria-label", word);
    node.style.setProperty("--place", place);
  }

  function emptyFace() {
    const node = make("span", "face");
    node.setAttribute("role", "img");
    node.hidden = true;
    return node;
  }

  const rows = new Map();
  let show = null;
  let votes = {};
  let mine = null;
  let trouble = "";
  let busy = false;

  function row(id) {
    const node = make("li");
    const name = make("strong");
    const facts = make("p", "facts");
    const button = make("button");
    button.type = "button";
    button.addEventListener("click", () => cast(mine?.lane === id ? null : id));
    const words = make("div", "cast-info");
    const who = make("p", "who");
    const live = make("span", "now");
    live.append(make("i"), document.createTextNode("Live"));
    const fight = make("span", "combat-dot");
    fight.title = "In combat";
    fight.setAttribute("aria-label", "In combat");
    who.append(name, make("span", "lane", id), fight);
    const under = make("div", "under");
    under.append(live, facts);
    words.append(who, under);
    const race = emptyFace();
    const cls = emptyFace();
    const faces = make("span", "faces");
    faces.append(race, cls);
    node.append(faces, words, button);
    return { node, name, facts, button, fight, race, cls };
  }

  function set(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function vitalBar(kind, label, value) {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    const state = kind === "hp" ? (pct <= 25 ? " crit" : pct <= 50 ? " low" : "") : "";
    const wrap = make("span", `now-vital ${kind}${state}`);
    const track = make("span", "now-bar");
    const fill = make("i");
    fill.style.width = `${pct}%`;
    track.append(fill);
    wrap.append(make("span", "now-vital-lbl", label), track, make("span", "now-vital-num", `${pct}%`));
    return wrap;
  }

  function drawNowCard() {
    const card = at("now-card");
    if (!card) return;
    const lane = show?.shown && show.lanes?.find((one) => one.id === show.shown);
    if (!lane) {
      card.hidden = true;
      card.textContent = "";
      return;
    }
    card.dataset.class = lane.class ? lane.class.toLowerCase().replace(/[^a-z]/g, "") : "";
    card.dataset.dead = lane.dead ? "1" : "0";
    card.dataset.combat = lane.combat ? "1" : "0";

    const header = make("div", "now-head");
    const identity = make("div", "now-id");
    identity.append(make("span", "now-lane", lane.id), make("strong", "now-name", lane.name));
    const showXp = lane.xpHour !== null && (lane.xpHour > 0 || (lane.level ?? 0) > 1);
    const meta = [
      lane.level ? `L${lane.level}${lane.class ? ` ${lane.class}` : ""}` : lane.class || null,
      lane.zone,
      Number.isFinite(lane.xpShare) && lane.xpShare > 0 ? `${Math.round(lane.xpShare * 100)}% XP` : null,
      showXp ? `${short(lane.xpHour)} XP/h` : null,
      lane.copperHour !== null && lane.copperHour !== 0 ? `${coins(lane.copperHour)}/h` : null,
      lane.nextLevel ? `next ${lane.nextLevel}` : null,
    ].filter(Boolean);
    if (meta.length) identity.append(make("span", "now-meta", meta.join(" · ")));
    header.append(identity);

    const vitals = make("div", "now-vitals");
    const usesMana = !["warrior", "rogue"].includes(card.dataset.class);
    if (lane.dead) {
      vitals.append(make("span", "now-badge dead", "Ghost / Dead"));
    } else if (Number.isFinite(lane.hp)) {
      vitals.append(vitalBar("hp", "HP", lane.hp));
      if (usesMana && Number.isFinite(lane.mana) && lane.mana >= 0) vitals.append(vitalBar("mana", "MP", lane.mana));
    }
    if (lane.target) {
      const target = make("span", "now-target");
      target.append(make("i"), document.createTextNode(lane.target));
      vitals.append(target);
    }
    if (vitals.childNodes.length) header.append(vitals);

    const genericNow = lane.now && lane.headline && /^win this fight$/i.test(lane.now);
    const primaryNow = genericNow ? lane.headline : (lane.now || lane.headline || null);
    const secondaryHeadline = !genericNow && lane.headline && lane.now && lane.headline.toLowerCase() !== lane.now.toLowerCase() ? lane.headline : null;
    const whereTravel = [lane.where, lane.how].filter(Boolean).join(" · ") || null;
    const logSummary = [lane.quests, lane.objectives].filter(Boolean).join(" · ") || null;

    const rowsData = [
      ["Now", primaryNow, true],
      ["Doing", secondaryHeadline, false],
      ["Next", lane.next, false],
      ["Quest", lane.quest, false],
      ["Route", lane.route, false],
      ["Where", whereTravel, false],
      ["Log", logSummary, false],
    ].filter(([, value]) => value);

    const frag = document.createDocumentFragment();
    frag.append(header);
    if (rowsData.length) {
      const grid = make("dl", "now-grid");
      for (const [label, value, primary] of rowsData) {
        const item = make("div", primary ? "now-item primary" : "now-item");
        item.append(make("dt", "", label), make("dd", "", value));
        grid.append(item);
      }
      frag.append(grid);
    }
    card.replaceChildren(frag);
    card.hidden = false;
  }

  function laneFacts(lane) {
    if (lane.away) return [lane.level && `L${lane.level}`, lane.away].filter(Boolean).join(" · ");
    const showXp = lane.xpHour !== null && (lane.xpHour > 0 || (lane.level ?? 0) > 1);
    return [
      lane.level && `L${lane.level}`,
      showXp && `${short(lane.xpHour)} XP/h`,
      lane.copperHour !== null && `${coins(lane.copperHour)}/h`,
    ].filter(Boolean).join(" · ");
  }

  function draw() {
    const all = show?.lanes ?? [];
    const lanes = [...all.filter((lane) => !lane.away), ...all.filter((lane) => lane.away)];
    for (const [id, { node }] of rows) if (!lanes.some((lane) => lane.id === id)) { node.remove(); rows.delete(id); }
    lanes.forEach((lane, place) => {
      if (!rows.has(lane.id)) rows.set(lane.id, row(lane.id));
      const { node, name, facts, button, fight, race, cls } = rows.get(lane.id);
      const on = show.shown === lane.id;
      const own = mine?.lane === lane.id;
      const count = votes[lane.id] ?? 0;
      set(name, lane.name);
      face(race, lane.race);
      face(cls, lane.class);
      node.dataset.class = lane.class ? lane.class.toLowerCase().replace(/[^a-z]/g, "") : "";
      node.classList.toggle("away", Boolean(lane.away));
      node.classList.toggle("in-combat", Boolean(lane.combat && !lane.away));
      fight.hidden = !(lane.combat && !lane.away);
      button.hidden = Boolean(lane.away);
      set(facts, laneFacts(lane));
      node.classList.toggle("on", on);
      node.classList.toggle("own", own);
      set(button, count === 0 ? "Vote" : count === 1 ? "1 vote" : `${count} votes`);
      button.setAttribute("aria-pressed", String(own));
      button.setAttribute("aria-label", own ? `Take back your vote for ${lane.name}` : `Vote for ${lane.name}${count ? `, ${count} so far` : ""}`);
      // Moving a row that is where it belongs would take the focus from its button.
      if (at("cast").children[place] !== node) at("cast").insertBefore(node, at("cast").children[place] ?? null);
    });
    drawNowCard();
    tell();
  }

  function tell() {
    const line = at("ballot");
    const left = mine ? mine.until - Date.now() : 0;
    if (mine && left <= 0) {
      mine = null;
      return draw();
    }
    const playing = show?.lanes.some((one) => !one.away);
    const lane = mine && show?.lanes.find((one) => one.id === mine.lane && !one.away);
    line.hidden = !playing;
    line.classList.toggle("bad", trouble !== "");
    // The clock stands beside the words, or a screen reader would say them every second.
    set(at("left"), lane && !trouble ? `Your vote ends in ${clock(left)}.` : "");
    if (trouble) set(at("told"), trouble);
    else if (lane) set(at("told"), show.shown === mine.lane ? `${lane.name} is on.` : `${lane.name} comes on next.`);
    else if (playing) set(at("told"), "Vote for a character and the show goes there, unless there is a PvP fight. A vote lasts three minutes.");
  }

  function ballot(answer) {
    votes = answer.votes ?? {};
    mine = answer.mine ? { lane: answer.mine.lane, until: Date.now() + answer.mine.leftMs } : null;
  }

  async function cast(lane) {
    if (busy) return;
    busy = true;
    try {
      const answer = await fetch("vote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lane }), signal: AbortSignal.timeout(8000) });
      const said = await answer.json();
      if (answer.status === 401) return location.reload();
      trouble = answer.ok ? "" : said.error;
      if (answer.ok) ballot(said);
    } catch {
      trouble = "The vote did not arrive. Try again.";
    } finally {
      busy = false;
    }
    draw();
  }

  setInterval(tell, 1000);
  window.camVotes = {
    /** Whether somebody's vote is running: then the page asks more often. */
    get running() { return Object.keys(votes).length > 0; },
    update(state) {
      show = state.show;
      trouble = "";
      ballot(state);
      draw();
    },
  };
})();
