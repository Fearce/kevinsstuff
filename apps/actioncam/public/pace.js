"use strict";
/** 1–60 leveling pace by class: latest live projections vs. offline planner and the 200 h goal. */
(() => {
  const TARGET_H = 200;
  const BAR_MAX_H = 280;
  const SOURCE_DATE = "1 Jan 2027, 18:45";

  /** The class icon order in `faces.webp`, matching `votes.js`. */
  const FACES = ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"];

  /** Exact figures from `agent_docs/PACE-REPORT.md` (wowforever_vow). */
  const CLASSES = [
    {
      name: "Mage",
      liveH: 150,
      liveLabel: "150 h",
      liveSource: "1 Jan (builds 269–290)",
      dec30H: 163,
      offlineH: 190,
      offline40to60H: 101,
      note: "26k–27k XP/h at 40–49 · First 60: Mage Misha (40–60 in 117 h played)",
    },
    {
      name: "Druid",
      liveH: 158,
      liveLabel: "158 h",
      liveSource: "1 Jan (builds 269–290)",
      dec30H: 177,
      offlineH: 205,
      offline40to60H: 107,
      note: "26k–27k XP/h at 40–49",
    },
    {
      name: "Warlock",
      liveH: 169,
      liveLabel: "169 h",
      liveSource: "1 Jan (builds 269–290)",
      dec30H: 150,
      offlineH: 214,
      offline40to60H: 109,
      note: "26k–27k XP/h at 40–49",
    },
    {
      name: "Rogue",
      liveH: 184,
      liveLabel: "184 h",
      liveSource: "M-lanes (17.6 h at 1–21)",
      dec30H: 186,
      offlineH: 272,
      offline40to60H: 148,
      note: "53% travel at 20–29 · projected past 30",
    },
    {
      name: "Paladin",
      liveH: 192,
      liveLabel: "192 h",
      liveSource: "1 Jan (builds 269–290)",
      dec30H: 195,
      offlineH: 216,
      offline40to60H: 108,
      note: "27.1k XP/h from 50 on",
    },
    {
      name: "Warrior",
      liveH: 200,
      liveLabel: "200 h",
      liveSource: "1 Jan (builds 269–290)",
      dec30H: null,
      offlineH: 266,
      offline40to60H: 141,
      note: "15.3k XP/h at 20–29 (44% travel)",
    },
    {
      name: "Priest",
      liveH: 213,
      liveLabel: "213 h",
      liveSource: "M-lanes (8.7 h, young)",
      dec30H: null,
      offlineH: 272,
      offline40to60H: 148,
      note: "Early-level sample only",
    },
    {
      name: "Hunter",
      liveH: null,
      liveLabel: "—",
      liveSource: "Too little data",
      dec30H: null,
      offlineH: 258,
      offline40to60H: 134,
      note: "27.6k XP/h at 50–59 (5.2 h, 0 deaths)",
    },
    {
      name: "Shaman",
      liveH: null,
      liveLabel: "—",
      liveSource: "Unmeasured",
      dec30H: null,
      offlineH: 267,
      offline40to60H: 142,
      note: "No live 1–60 projection yet",
    },
  ];

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function iconFor(name) {
    const key = name.toLowerCase();
    const place = FACES.indexOf(key);
    const node = make("span", "face pace-face");
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", name);
    node.title = name;
    if (place >= 0) node.style.setProperty("--place", place);
    else node.hidden = true;
    return node;
  }

  function paceStatus(row) {
    if (row.liveH === null) return "unmeasured";
    if (row.liveH <= TARGET_H) return "ok";
    return "over";
  }

  function renderBar(row) {
    const wrap = make("div", "pace-bar");
    const track = make("div", "pace-track");
    const goal = make("span", "pace-goal");
    goal.style.left = `${(TARGET_H / BAR_MAX_H) * 100}%`;
    goal.title = `${TARGET_H} h goal`;
    track.append(goal);

    const offFill = make("span", "pace-fill is-offline");
    offFill.style.width = `${Math.min(100, (row.offlineH / BAR_MAX_H) * 100)}%`;
    offFill.title = `Offline plan: ${row.offlineH} h`;
    track.append(offFill);

    if (row.liveH !== null) {
      const liveFill = make("span", `pace-fill is-live ${row.liveH > TARGET_H ? "is-over" : ""}`.trim());
      liveFill.style.width = `${Math.min(100, (row.liveH / BAR_MAX_H) * 100)}%`;
      liveFill.title = `Live projection: ${row.liveH} h (${row.liveSource})`;
      track.append(liveFill);
    }

    const legend = make("div", "pace-bar-meta");
    const primary = make("strong", `pace-hours ${paceStatus(row)}`, row.liveH !== null ? row.liveLabel : `${row.offlineH} h plan`);
    legend.append(primary, make("span", "pace-src", row.liveH !== null ? row.liveSource : "offline estimate"));
    wrap.append(track, legend);
    return wrap;
  }

  function render() {
    const root = document.getElementById("pace");
    if (!root) return;

    const head = make("div", "head");
    const titleWrap = make("div", "pace-title");
    titleWrap.append(make("h2", "", "1–60 leveling pace"), make("span", "pace-goal-pill", `Goal: < ${TARGET_H} h`));
    const stamp = make("span", "pace-stamp", `Measured ${SOURCE_DATE}`);
    head.append(titleWrap, stamp);

    const lead = make(
      "p",
      "pace-lead",
      "Live 1–60 projections from bot play compared against the 30 Dec offline planner (colored bar = live, dim bar = offline, tick = 200 h goal).",
    );

    const wrap = make("div", "pvp-wrap pace-wrap");
    const table = make("table", "pvp-table pace-table");
    const thead = make("thead");
    const hr = make("tr");
    for (const label of ["Class", "1–60 projection", "30 Dec", "Offline (40–60)", "Notes"]) {
      hr.append(make("th", "", label));
    }
    thead.append(hr);

    const tbody = make("tbody");
    for (const row of CLASSES) {
      const tr = make("tr", `pace-row is-${paceStatus(row)}`);
      tr.dataset.class = row.name.toLowerCase();

      const tdClass = make("td", "pace-class");
      const classInner = make("span", "pace-class-inner");
      classInner.append(iconFor(row.name), make("strong", "cls-name", row.name));
      tdClass.append(classInner);

      const tdBar = make("td", "pace-proj");
      tdBar.append(renderBar(row));

      const tdDec = make("td", "pace-num pace-dec", row.dec30H !== null ? `${row.dec30H} h` : "—");
      const tdOff = make("td", "pace-num pace-off", `${row.offlineH} h (${row.offline40to60H} h)`);
      const tdNote = make("td", "pace-note", row.note);

      tr.append(tdClass, tdBar, tdDec, tdOff, tdNote);
      tbody.append(tr);
    }

    table.append(thead, tbody);
    wrap.append(table);

    const foot = make(
      "p",
      "pace-foot",
      "Completed levels use client /played; partial levels use bot running time (crafts excluded). Unmeasured offline totals for the last 5 classes share one kill-cost baseline. Human reference: Blizzard beta avg 1–20 was 20.5 h; Oct Priest solo benchmark 1–30 was 18–20 h.",
    );

    root.replaceChildren(head, lead, wrap, foot);
    root.hidden = false;
  }

  render();
})();
