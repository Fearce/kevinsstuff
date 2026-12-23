"use strict";
/** The characters playing now, and the viewers' votes for the next one. `cam.js` hands it every state of the show. */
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
    const words = make("div");
    const who = make("p", "who");
    who.append(name, make("span", "now", "on now"));
    words.append(who, facts);
    node.append(words, button);
    return { node, name, facts, button };
  }

  function set(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function draw() {
    const lanes = show?.lanes ?? [];
    for (const [id, { node }] of rows) if (!lanes.some((lane) => lane.id === id)) { node.remove(); rows.delete(id); }
    lanes.forEach((lane, place) => {
      if (!rows.has(lane.id)) rows.set(lane.id, row(lane.id));
      const { node, name, facts, button } = rows.get(lane.id);
      const on = show.shown === lane.id;
      const own = mine?.lane === lane.id;
      const count = votes[lane.id] ?? 0;
      set(name, lane.name);
      set(facts, [lane.level && `level ${lane.level}`, lane.xpHour !== null && `${short(lane.xpHour)} XP/h`, lane.copperHour !== null && `${coins(lane.copperHour)}/h`].filter(Boolean).join(" · "));
      node.classList.toggle("on", on);
      node.classList.toggle("own", own);
      set(button, count === 0 ? "Vote" : count === 1 ? "1 vote" : `${count} votes`);
      button.setAttribute("aria-pressed", String(own));
      button.setAttribute("aria-label", own ? `Take back your vote for ${lane.name}` : `Vote for ${lane.name}${count ? `, ${count} so far` : ""}`);
      // Moving a row that is where it belongs would take the focus from its button.
      if (at("cast").children[place] !== node) at("cast").insertBefore(node, at("cast").children[place] ?? null);
    });
    tell();
  }

  function tell() {
    const line = at("ballot");
    const left = mine ? mine.until - Date.now() : 0;
    if (mine && left <= 0) {
      mine = null;
      return draw();
    }
    const lane = mine && show?.lanes.find((one) => one.id === mine.lane);
    line.hidden = !show?.lanes.length;
    line.classList.toggle("bad", trouble !== "");
    // The clock stands beside the words, or a screen reader would say them every second.
    set(at("left"), lane && !trouble ? `Your vote ends in ${clock(left)}.` : "");
    if (trouble) set(at("told"), trouble);
    else if (lane) set(at("told"), show.shown === mine.lane ? `${lane.name} is on.` : `${lane.name} comes on next.`);
    else if (show?.lanes.length) set(at("told"), "Vote for a character and the show goes there, unless there is a PvP fight. A vote lasts three minutes.");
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
