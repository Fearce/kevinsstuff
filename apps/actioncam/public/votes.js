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
    const pvp = make("span", "pvp-tag", "PVP");
    pvp.hidden = true;
    const build = make("span", "build");
    build.hidden = true;
    who.append(name, make("span", "lane", id), pvp, build, fight);
    const under = make("div", "under");
    under.append(live, facts);
    words.append(who, under);
    const race = emptyFace();
    const cls = emptyFace();
    const faces = make("span", "faces");
    faces.append(race, cls);
    node.append(faces, words, button);
    return { node, name, facts, button, fight, pvp, build, race, cls };
  }

  function set(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function shortBuild(build) {
    if (!build) return "";
    return /^[0-9a-f]{8,}$/i.test(build) ? build.slice(0, 7) : build;
  }

  function drawBuild(node, lane) {
    const label = shortBuild(lane.build);
    const state = lane.updateState || "";
    const active = state && state !== "current";
    const text = [label, active && state].filter(Boolean).join(" · ");
    if (!text) {
      node.hidden = false;
      set(node, "version unknown");
      const tip = lane.buildReason || (lane.away
        ? `Version unknown (${lane.away})`
        : "No build version reported — lane sender may be older than action-cam-sender-10 or missing update-status.json");
      if (node.title !== tip) node.title = tip;
      node.dataset.state = "unknown";
      return;
    }
    node.hidden = false;
    set(node, text);
    const tip = [
      lane.build && `Build ${lane.build}`,
      state && (lane.updateDetail ? `${state}: ${lane.updateDetail}` : state),
    ].filter(Boolean).join(" · ");
    if (node.title !== tip) node.title = tip;
    node.dataset.state = !active ? (state === "current" ? "ok" : "") : /fail|err|bad|crash/i.test(state) ? "bad" : "busy";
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

  function drawPvpBar(lanes) {
    const bar = at("pvp-live");
    if (!bar) return;
    const fighting = lanes.filter((lane) => lane.pvp && !lane.away);
    bar.hidden = fighting.length === 0;
    if (fighting.length === 0) {
      bar.replaceChildren();
      return;
    }
    const items = fighting.map((lane) => {
      const onAir = show?.shown === lane.id;
      const votedHere = mine?.lane === lane.id;
      const otherVote = mine && mine.lane !== lane.id;
      const wrap = make("div", onAir ? "pvp-live-item on-air" : "pvp-live-item");
      const badge = make("span", "pvp-live-badge");
      badge.append(make("i"), document.createTextNode("PvP live"));
      const desc = make("span", "pvp-live-text");
      const who = make("strong", "", lane.name);
      desc.append(who);
      if (lane.pvpEnemy) desc.append(document.createTextNode(` vs ${lane.pvpEnemy}`));
      wrap.append(badge, desc);
      if (!onAir || otherVote) {
        const jump = make("button", "pvp-jump-btn", otherVote ? "Jump to PvP" : "Watch PvP");
        jump.type = "button";
        jump.disabled = busy;
        jump.addEventListener("click", () => {
          cast(votedHere ? null : lane.id);
          at("screen")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
        wrap.append(jump);
      } else {
        wrap.append(make("span", "pvp-live-state", "On air · locked until over"));
      }
      return wrap;
    });
    bar.replaceChildren(...items);
  }

  function draw() {
    const all = show?.lanes ?? [];
    const lanes = [...all.filter((lane) => !lane.away), ...all.filter((lane) => lane.away)];
    for (const [id, { node }] of rows) if (!lanes.some((lane) => lane.id === id)) { node.remove(); rows.delete(id); }
    lanes.forEach((lane, place) => {
      if (!rows.has(lane.id)) rows.set(lane.id, row(lane.id));
      const { node, name, facts, button, fight, pvp, build, race, cls } = rows.get(lane.id);
      const on = show.shown === lane.id;
      const own = mine?.lane === lane.id;
      const count = votes[lane.id] ?? 0;
      const inPvp = Boolean(lane.pvp && !lane.away);
      set(name, lane.name);
      face(race, lane.race);
      face(cls, lane.class);
      node.dataset.class = lane.class ? lane.class.toLowerCase().replace(/[^a-z]/g, "") : "";
      node.classList.toggle("away", Boolean(lane.away));
      node.classList.toggle("in-combat", Boolean(lane.combat && !lane.away));
      node.classList.toggle("in-pvp", inPvp);
      fight.hidden = !(lane.combat && !lane.away) || inPvp;
      pvp.hidden = !inPvp;
      if (inPvp) pvp.title = lane.pvpEnemy ? `PvP live vs ${lane.pvpEnemy}` : "PvP live";
      drawBuild(build, lane);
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
    drawPvpBar(lanes);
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
