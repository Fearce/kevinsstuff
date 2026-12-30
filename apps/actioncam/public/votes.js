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
  let pickedPlanLane = null;
  let planExpanded = false;
  let lastPlanSig = "";

  function row(id) {
    const node = make("li");
    const name = make("strong");
    const facts = make("p", "facts");
    const button = make("button");
    button.type = "button";
    button.addEventListener("click", () => cast(mine?.lane === id ? null : id));
    const words = make("div", "cast-info");
    words.title = "Click to view this character's plan";
    words.addEventListener("click", () => {
      pickedPlanLane = id;
      planExpanded = false;
      drawPlan(show?.lanes ?? []);
    });
    const who = make("p", "who");
    const live = make("span", "now");
    live.append(make("i"), document.createTextNode("Live"));
    const fight = make("span", "combat-mark");
    fight.title = "In combat";
    fight.setAttribute("aria-label", "In combat");
    const pvp = make("span", "pvp-tag", "PVP");
    pvp.hidden = true;
    const build = make("span", "build");
    build.hidden = true;
    who.append(name, make("span", "lane", id), fight, pvp, build);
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

  function shortUpdateState(state) {
    if (!state || state === "current" || state === "updated") return "";
    if (/waiting for a safe/i.test(state)) return "queued";
    if (/downloading/i.test(state)) return "updating";
    return state;
  }

  function drawBuild(node, lane) {
    const label = shortBuild(lane.build);
    const state = lane.updateState || "";
    const badgeState = shortUpdateState(state);
    const text = [label, badgeState].filter(Boolean).join(" · ");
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
    const green = state === "current" || state === "updated";
    const how = state === "current" ? "the newest build" : state;
    const tip = [
      lane.build && `Build ${lane.build}`,
      state && (lane.updateDetail ? `${how}: ${lane.updateDetail}` : how),
    ].filter(Boolean).join(" · ");
    if (node.title !== tip) node.title = tip;
    node.dataset.state = !state ? "" : green ? "ok" : /fail|stuck|err|bad|crash/i.test(state) ? "bad" : "busy";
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

  const CLASS_RE = /\b(Warrior|Paladin|Hunter|Rogue|Priest|Shaman|Mage|Warlock|Druid)\b/gi;
  function appendColoredText(parent, text) {
    const str = String(text ?? "");
    let last = 0;
    CLASS_RE.lastIndex = 0;
    let m;
    while ((m = CLASS_RE.exec(str)) !== null) {
      if (m.index > last) parent.append(document.createTextNode(str.slice(last, m.index)));
      const span = make("span", "cls-name", m[0]);
      span.dataset.class = m[0].toLowerCase();
      parent.append(span);
      last = m.index + m[0].length;
    }
    if (last < str.length) parent.append(document.createTextNode(str.slice(last)));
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
      if (lane.pvpEnemy) {
        desc.append(document.createTextNode(" vs "));
        appendColoredText(desc, lane.pvpEnemy);
      }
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

  function ago(ms) {
    if (!ms || ms <= 0) return "";
    const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    return `${Math.floor(s / 3600)}h ago`;
  }

  function lastBadgeInfo(step) {
    if (!step) return { label: "LAST", cls: "is-empty", text: "No completed step yet" };
    if (step.status === "done") return { label: "DONE ✓", cls: "is-done" };
    if (step.status === "skipped") return { label: "SKIPPED", cls: "is-skip" };
    if (step.status === "gave_up") return { label: "GAVE UP", cls: "is-giveup" };
    return { label: "LAST", cls: "is-empty" };
  }

  function changeLabel(tag) {
    switch (tag) {
      case "done": return "DONE";
      case "skip": return "SKIP";
      case "give_up": return "GAVE UP";
      case "repeat": return "REPEAT";
      case "errand": return "ERRAND";
      default: return "SWITCH";
    }
  }

  function renderStepRow(roleLabel, roleClass, step, { highlight = false, why = "" } = {}) {
    const li = make("li", `plan-row ${roleClass}${highlight ? " is-now" : ""}`);
    const head = make("div", "plan-row-main");
    head.append(make("span", `plan-role ${roleClass}`, roleLabel));
    const body = make("div", "plan-row-body");
    if (!step || step.status === "unknown") {
      body.append(make("span", "plan-undecided", step?.title || "Not decided yet"));
    } else {
      if (step.action) body.append(make("span", "plan-action", step.action));
      body.append(make("span", "plan-title", step.title));
      if (step.place) body.append(make("span", "plan-place", step.place));
    }
    head.append(body);
    if (step?.progress) head.append(make("span", "plan-progress", step.progress));
    li.append(head);
    if (highlight && why) {
      const whyLine = make("p", "plan-why");
      whyLine.append(make("span", "plan-why-k", "Why"), document.createTextNode(why));
      li.append(whyLine);
    }
    return li;
  }

  function drawPlan(allLanes) {
    const panel = at("plan-panel");
    if (!panel) return;
    const withPlan = allLanes.filter((l) => l.plan && !l.away);
    if (withPlan.length === 0) {
      panel.hidden = true;
      lastPlanSig = "";
      return;
    }
    panel.hidden = false;
    if (pickedPlanLane && !withPlan.some((l) => l.id === pickedPlanLane)) pickedPlanLane = null;
    const targetId = pickedPlanLane || (withPlan.some((l) => l.id === show?.shown) ? show.shown : withPlan[0].id);
    const lane = withPlan.find((l) => l.id === targetId) || withPlan[0];
    const plan = lane.plan;
    const sig = JSON.stringify({ id: lane.id, shown: show?.shown, picked: pickedPlanLane, exp: planExpanded, ids: withPlan.map((l) => [l.id, l.name, l.class]), plan, q: lane.quests, o: lane.objectives });
    if (sig === lastPlanSig) return;
    lastPlanSig = sig;

    panel.dataset.class = lane.class ? lane.class.toLowerCase().replace(/[^a-z]/g, "") : "";
    const top = make("div", "plan-top");
    const heading = make("div", "plan-heading");
    heading.append(make("h2", "", "Plan"));
    const metaParts = [plan.route, lane.quests && (lane.objectives ? `${lane.quests} · ${lane.objectives}` : lane.quests)].filter(Boolean);
    if (metaParts.length) heading.append(make("span", "plan-route", metaParts.join(" · ")));
    top.append(heading);

    const tabs = make("div", "plan-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Choose character plan");
    for (const one of withPlan) {
      const btn = make("button", one.id === lane.id ? "plan-tab active" : "plan-tab");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(one.id === lane.id));
      btn.dataset.class = one.class ? one.class.toLowerCase().replace(/[^a-z]/g, "") : "";
      if (show?.shown === one.id) btn.append(make("i", "plan-live-dot"));
      btn.append(document.createTextNode(one.name), make("span", "plan-tab-lane", one.id));
      btn.addEventListener("click", () => {
        pickedPlanLane = one.id === show?.shown ? null : one.id;
        planExpanded = false;
        drawPlan(show?.lanes ?? []);
      });
      tabs.append(btn);
    }
    top.append(tabs);

    // Default view: EXACTLY 4 ordered rows (1 back, current highlighted + why, next, then).
    const list = make("ol", "plan-rows");
    const lastInfo = lastBadgeInfo(plan.last);
    const lastStep = plan.last || { title: lastInfo.text, status: "unknown" };
    list.append(renderStepRow(lastInfo.label, lastInfo.cls, lastStep));
    const nowLabel = plan.now?.status === "errand" ? "ERRAND" : "NOW";
    const nowClass = plan.now?.status === "errand" ? "is-errand" : "is-now";
    const distinctWhy = plan.why && plan.why.trim().toLowerCase() !== (plan.now?.title ?? "").trim().toLowerCase() ? plan.why : "";
    list.append(renderStepRow(nowLabel, nowClass, plan.now, { highlight: true, why: distinctWhy }));
    const next0 = plan.next?.[0] || { title: "Not decided yet", status: "unknown" };
    const next1 = plan.next?.[1] || { title: "Not decided yet", status: "unknown" };
    list.append(renderStepRow("NEXT", next0.status === "unknown" ? "is-empty" : "is-next", next0));
    list.append(renderStepRow("THEN", next1.status === "unknown" ? "is-empty" : "is-then", next1));

    const nodes = [top, list];

    // Brief inline change notice only when the plan recently pivoted (skip, give_up, repeat, errand, switch) —
    // normal `done` completions are already shown in Row 1 (`DONE ✓`).
    const changes = plan.changes ?? [];
    const latestChange = changes.find((c) => c.tag !== "done" && c.reason);
    if (latestChange && latestChange.reason) {
      const note = make("p", "plan-change-note");
      note.append(
        make("span", `plan-chg-tag tag-${latestChange.tag}`, changeLabel(latestChange.tag)),
        make("span", "plan-chg-text", `${latestChange.what} — ${latestChange.reason}`),
        ...(latestChange.atMs ? [make("span", "plan-chg-age", ago(latestChange.atMs))] : []),
      );
      nodes.push(note);
    }

    // Expandable full plan & change history (1 click/tap away, collapsed by default).
    const more = plan.more ?? [];
    const extraCount = more.length + changes.length;
    if (extraCount > 0) {
      const foot = make("div", "plan-foot");
      const toggle = make("button", "plan-more-btn");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", String(planExpanded));
      toggle.textContent = planExpanded
        ? "Hide full plan & history ▴"
        : `Full plan & change history (${extraCount}) ▾`;
      toggle.addEventListener("click", () => {
        planExpanded = !planExpanded;
        drawPlan(show?.lanes ?? []);
      });
      foot.append(toggle);
      nodes.push(foot);

      if (planExpanded) {
        const drawer = make("div", "plan-drawer");
        if (more.length > 0) {
          drawer.append(make("h3", "plan-subhead", "Later steps"));
          const moreList = make("ol", "plan-more-list");
          for (const s of more) {
            moreList.append(renderStepRow("LATER", "is-then", s));
          }
          drawer.append(moreList);
        }
        if (changes.length > 0) {
          drawer.append(make("h3", "plan-subhead", "Recent plan changes"));
          const chgList = make("ul", "plan-changes");
          for (const c of changes) {
            const item = make("li", "plan-change-item");
            item.append(
              make("span", `plan-chg-tag tag-${c.tag}`, changeLabel(c.tag)),
              make("strong", "plan-chg-what", c.what),
              ...(c.reason ? [make("span", "plan-chg-reason", c.reason)] : []),
              ...(c.atMs ? [make("span", "plan-chg-age", ago(c.atMs))] : []),
            );
            chgList.append(item);
          }
          drawer.append(chgList);
        }
        nodes.push(drawer);
      }
    }
    panel.replaceChildren(...nodes);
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
    drawPlan(lanes);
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
