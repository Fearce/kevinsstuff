"use strict";
(() => {
  const PAGE = 12;
  const at = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const link = (href, text, className) => {
    const node = make("a", className, text);
    node.href = href;
    return node;
  };
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const all = (things) => (things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things.at(-1)}` : things.join(""));
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const day = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const moment = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const span = (from, to) => (day(from) === day(to) ? day(from) : `${day(from)} to ${day(to)}`);
  const beats = (fight) => {
    const foes = all((fight.beaten ?? []).map((who) => `a ${who}`));
    if (fight.outcome === "lost") return `vs ${foes}`;
    if (fight.outcome === "split") return `beats ${foes} (1v2)`;
    return `beats ${foes}`;
  };
  const outcome = ({ outcome }) => (outcome === "split" ? "1v2 (won + fell)" : outcome.charAt(0).toUpperCase() + outcome.slice(1));

  const montageClass = (m) => m.class || (m.character ? (m.fights?.[0]?.class || "") : "");
  const montageHeading = (m) => {
    const base = m.character ? `${m.character} ${m.part || 1}` : `Montage ${m.number}`;
    return m.title ? `${base}: ${m.title}` : base;
  };

  async function load(root) {
    const answer = await fetch(`${root}montages.json`, { cache: "no-store" });
    if (answer.status === 401) { location.href = root || "./"; return null; }
    return answer.ok ? answer.json() : null;
  }

  /** Progress towards the next per-character two-song montage (filtered by selected class when active). */
  function next({ montages, footage }, selectedClass) {
    const chars = Array.isArray(footage?.characters) ? footage.characters : null;
    if (chars) {
      const visible = chars.filter((row) => !selectedClass || row.class === selectedClass);
      if (visible.length === 0) return null;
      const wrap = make("div", "next next-chars");
      const heading = selectedClass ? `Next ${selectedClass} montages` : "Progress towards next montages";
      wrap.append(make("h3", "next-head", heading));
      const list = make("ul", "next-list");
      for (const row of visible) {
        const wanted = row.wanted || 300;
        const missing = Number.isFinite(row.missingSeconds) ? row.missingSeconds : Math.max(0, wanted - row.seconds);
        const item = make("li", "next-item");
        if (row.class) item.dataset.class = row.class.toLowerCase();
        const top = make("div", "next-top");
        const who = make("span", "next-who");
        who.append(make("strong", "cls-name", row.name));
        if (row.class) {
          const pill = make("span", "cls-pill", row.class);
          pill.dataset.class = row.class.toLowerCase();
          who.append(pill);
        }
        if (row.lane) who.append(make("span", "next-lane", `Lane ${row.lane}`));
        const stat = missing === 0
          ? `${clock(row.seconds)} / ${clock(wanted)} · ${count(row.fights, "win")} · Ready`
          : `${clock(row.seconds)} / ${clock(wanted)} · ${count(row.fights, "win")} · ${clock(missing)} left`;
        top.append(who, make("span", "next-stat", stat));
        const bar = make("progress");
        bar.max = wanted;
        bar.value = Math.min(wanted, row.seconds);
        bar.setAttribute("aria-label", `${row.name} progress towards next montage`);
        item.append(top, bar);
        list.append(item);
      }
      wrap.append(list);
      return wrap;
    }
    if (!footage?.wanted || selectedClass) return null;
    const minutes = Math.round(footage.wanted / 60);
    const box = make("div", "next");
    const name = montages.length === 0 ? "The first montage" : "The next montage";
    const words = footage.fights === 0
      ? `${name} is cut once ${minutes} minutes of good fights are together.`
      : `${name} is cut once ${minutes} minutes of good fights are together. So far ${clock(footage.seconds)}, from ${count(footage.fights, "fight")}.`;
    box.append(make("p", "", words));
    if (footage.fights > 0) {
      const bar = make("progress");
      bar.max = footage.wanted;
      bar.value = footage.seconds;
      bar.setAttribute("aria-label", "Filmed for the next montage");
      box.append(bar);
    }
    return box;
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

  function card(kind, video, title, facts, { colorAfter = "", cls = "", badge = "", character = "" } = {}) {
    const item = make("li");
    if (cls) item.dataset.class = cls.toLowerCase();
    const go = link(`${kind}/${video.number}`);
    const cover = make("span", "cover");
    const picture = make("img");
    picture.src = `${kind}/${video.number}.jpg`;
    picture.alt = "";
    picture.loading = "lazy";
    picture.decoding = "async";
    picture.width = 960;
    picture.height = 540;
    cover.append(picture, make("span", "length", clock(video.seconds)));
    const titleEl = make("strong");
    if (colorAfter) {
      titleEl.append(document.createTextNode(title));
      appendColoredText(titleEl, colorAfter);
    } else {
      titleEl.textContent = title;
    }
    const metaEl = make("span", "facts");
    if (badge) {
      const pill = make("span", "cls-pill", badge);
      if (cls) pill.dataset.class = cls.toLowerCase();
      metaEl.append(pill);
      if (character && !title.includes(character)) metaEl.append(document.createTextNode(` ${character}`));
      metaEl.append(document.createTextNode(` · ${facts}`));
    } else {
      metaEl.textContent = facts;
    }
    go.append(cover, titleEl, metaEl);
    item.append(go);
    return item;
  }

  const soloCard = (montage) => {
    const cls = montageClass(montage);
    const facts = [montage.finale ? "Level 60 Finale" : "", count(montage.fights.length, "fight") + " won", span(montage.from, montage.to), montage.lane ? `Lane ${montage.lane}` : ""].filter(Boolean).join(" · ");
    return card("montages", montage, montageHeading(montage), facts, { cls, badge: cls, character: montage.character });
  };
  const sharedCard = (montage) => card("montages", montage, montageHeading(montage), `${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`);
  const clipCard = (clip) => card("clips", clip, `${clip.name} `, [outcome(clip), `Lane ${clip.lane}`, clip.zone, day(clip.fought)].filter(Boolean).join(" · "), { colorAfter: beats(clip), cls: clip.class });

  function grid(cards) {
    const list = make("ul");
    list.append(...cards);
    return list;
  }

  let selectedClass = "";
  function montageShelf(section, data) {
    const solo = data.montages.filter((m) => Boolean(m.character));
    const shared = data.montages.filter((m) => !m.character);
    const chars = Array.isArray(data.footage?.characters) ? data.footage.characters : [];
    const classes = [...new Set([
      ...solo.map(montageClass),
      ...chars.map((c) => c.class),
      ...data.clips.map((c) => c.class),
    ].filter(Boolean))].sort();
    if (selectedClass && !classes.includes(selectedClass)) selectedClass = "";

    const head = make("div", "head");
    head.append(make("h2", "", "PvP montages"));
    if (classes.length > 0) {
      const bar = make("div", "class-filter");
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", "Filter montages by class");
      const addChip = (label, value) => {
        const btn = make("button", "cls-chip", label);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(selectedClass === value));
        if (value) btn.dataset.class = value.toLowerCase();
        if (selectedClass === value) btn.classList.add("active");
        btn.addEventListener("click", () => {
          selectedClass = value;
          montageShelf(section, data);
        });
        bar.append(btn);
      };
      addChip("All classes", "");
      for (const cls of classes) addChip(cls, cls);
      head.append(bar);
    }

    const children = [head];
    const warn = data.diskWarning || data.footage?.diskWarning;
    if (warn) {
      const banner = make("p", "disk-warn", warn);
      banner.setAttribute("role", "status");
      children.push(banner);
    }

    const visibleSolo = solo.filter((m) => !selectedClass || montageClass(m) === selectedClass);
    if (visibleSolo.length > 0) {
      children.push(grid(visibleSolo.map(soloCard)));
    } else if (selectedClass) {
      children.push(make("p", "empty-class", `No ${selectedClass} montages yet. Once a ${selectedClass} has enough PvP wins for a full two-song montage, it appears here.`));
    }

    const progress = next(data, selectedClass);
    if (progress) children.push(progress);

    if (shared.length > 0 && !selectedClass) {
      const old = make("div", "old-shared");
      old.append(
        make("h3", "", "Old shared montages"),
        make("p", "old-note", "Historical multi-character montages kept from before per-character reels."),
        grid(shared.map(sharedCard)),
      );
      children.push(old);
    }

    section.replaceChildren(...children);
    section.hidden = data.montages.length === 0 && !progress && !warn;
  }

  /** Every fight, the newest first, a dozen at a time. */
  const chosen = { name: "", shown: PAGE };
  function clipShelf(section, clips) {
    const newest = [...clips].sort((a, b) => b.fought - a.fought);
    const names = [...new Set(newest.map((clip) => clip.name))].sort();
    if (!names.includes(chosen.name)) chosen.name = "";
    const fitting = newest.filter((clip) => !chosen.name || clip.name === chosen.name);
    const again = () => clipShelf(section, clips);
    const head = make("div", "head");
    head.append(make("h2", "", "Fight clips"));
    if (names.length > 1) {
      const select = make("select");
      select.id = "whose";
      select.setAttribute("aria-label", "Whose fights");
      select.append(new Option("All characters", ""), ...names.map((name) => new Option(name, name, false, name === chosen.name)));
      select.addEventListener("change", () => { Object.assign(chosen, { name: select.value, shown: PAGE }); again(); at("whose").focus(); });
      head.append(select);
    }
    section.replaceChildren(head, grid(fitting.slice(0, chosen.shown).map(clipCard)));
    if (fitting.length > chosen.shown) {
      const more = make("button", "more", `Show more (${fitting.length - chosen.shown})`);
      more.type = "button";
      more.addEventListener("click", () => {
        const first = chosen.shown;
        chosen.shown += PAGE;
        again();
        section.querySelectorAll("li a")[first]?.focus();
      });
      section.append(more);
    }
    section.hidden = clips.length === 0;
  }

  const PVP_PAGE = 25;
  const pvpChosen = { name: "", outcome: "", shown: PVP_PAGE };
  const stamp = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  function pvpShelf(section, fights) {
    if (!section) return;
    const newest = [...fights].sort((a, b) => b.fought - a.fought || b.id.localeCompare(a.id));
    const names = [...new Set(newest.map((fight) => fight.name))].sort();
    if (!names.includes(pvpChosen.name)) pvpChosen.name = "";
    const fitting = newest.filter((fight) => (!pvpChosen.name || fight.name === pvpChosen.name) && (!pvpChosen.outcome || fight.outcome === pvpChosen.outcome));
    const again = () => pvpShelf(section, fights);
    const head = make("div", "head");
    const titleWrap = make("div", "pvp-title");
    titleWrap.append(make("h2", "", "PvP fight log"));
    const wins = fitting.filter((f) => f.outcome === "won").length;
    const losses = fitting.length - wins;
    if (fitting.length > 0) {
      const tally = make("span", "pvp-tally");
      tally.append(make("span", "w", `${wins}W`), " – ", make("span", "l", `${losses}L`));
      titleWrap.append(tally);
    }
    head.append(titleWrap);
    const filters = make("div", "pvp-filters");
    if (names.length > 1) {
      const select = make("select");
      select.id = "pvp-whose";
      select.setAttribute("aria-label", "Filter PvP log by character");
      select.append(new Option("All characters", ""), ...names.map((name) => new Option(name, name, false, name === pvpChosen.name)));
      select.addEventListener("change", () => { Object.assign(pvpChosen, { name: select.value, shown: PVP_PAGE }); again(); at("pvp-whose").focus(); });
      filters.append(select);
    }
    const resSelect = make("select");
    resSelect.id = "pvp-outcome";
    resSelect.setAttribute("aria-label", "Filter PvP log by result");
    resSelect.append(
      new Option("All results", "", false, pvpChosen.outcome === ""),
      new Option("Wins", "won", false, pvpChosen.outcome === "won"),
      new Option("Losses", "lost", false, pvpChosen.outcome === "lost"),
    );
    resSelect.addEventListener("change", () => { Object.assign(pvpChosen, { outcome: resSelect.value, shown: PVP_PAGE }); again(); at("pvp-outcome").focus(); });
    filters.append(resSelect);
    head.append(filters);

    const wrap = make("div", "pvp-wrap");
    const table = make("table", "pvp-table");
    const thead = make("thead");
    const hrow = make("tr");
    for (const col of ["When", "Character", "Opponent", "Result", "Zone", "Clip"]) hrow.append(make("th", "", col));
    thead.append(hrow);
    const tbody = make("tbody");
    if (fitting.length === 0) {
      const empty = make("tr", "pvp-empty");
      const cell = make("td", "", "No fights match this filter.");
      cell.colSpan = 6;
      empty.append(cell);
      tbody.append(empty);
    }
    for (const fight of fitting.slice(0, pvpChosen.shown)) {
      const row = make("tr", `pvp-row ${fight.outcome}`);
      if (fight.class) row.dataset.class = fight.class.toLowerCase();
      const whenCell = make("td", "pvp-meta pvp-when", stamp(fight.fought));
      row.append(whenCell);
      const who = make("td", "pvp-char");
      who.append(make("strong", "", fight.name));
      const meta = [fight.level ? `L${fight.level}` : "", fight.class, fight.lane ? `Lane ${fight.lane}` : ""].filter(Boolean).join(" · ");
      if (meta) who.append(make("span", "pvp-meta", ` ${meta}`));
      row.append(who);
      const opp = make("td", "pvp-opp");
      appendColoredText(opp, fight.opponent);
      row.append(opp);
      const badgeCell = make("td", "pvp-result");
      badgeCell.append(make("span", `pvp-badge ${fight.outcome}`, fight.outcome === "won" ? "Won" : "Lost"));
      row.append(badgeCell);
      row.append(make("td", "pvp-meta pvp-zone", fight.zone || "—"));
      const clipCell = make("td", "pvp-action");
      if (fight.clip) {
        clipCell.append(link(`clips/${fight.clip}`, "Watch clip", "pvp-clip"));
      } else {
        const reason = fight.clipReason || "No recording captured";
        const pending = /rendering|waiting/i.test(reason);
        const tag = make("span", pending ? "pvp-clip-reason pending" : "pvp-clip-reason missing", reason);
        tag.title = reason;
        clipCell.append(tag);
      }
      row.append(clipCell);
      tbody.append(row);
    }
    table.append(thead, tbody);
    wrap.append(table);
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const missingRecent = fitting.filter((f) => !f.clip && f.fought >= cutoff && !/rendering|waiting/i.test(f.clipReason || ""));
    const children = [head];
    if (missingRecent.length > 0) {
      const alert = make("p", "pvp-missing-alert");
      alert.setAttribute("role", "status");
      const sample = missingRecent[0];
      const why = sample.clipReason || "No recording captured";
      alert.textContent = `${count(missingRecent.length, "recent fight")} missing a clip — latest: ${sample.name} (${why})`;
      children.push(alert);
    }
    children.push(wrap);
    section.replaceChildren(...children);
    if (fitting.length > pvpChosen.shown) {
      const more = make("button", "more", `Show more (${fitting.length - pvpChosen.shown})`);
      more.type = "button";
      more.addEventListener("click", () => { pvpChosen.shown += PVP_PAGE; again(); });
      section.append(more);
    }
    section.hidden = fights.length === 0;
  }

  let drawn = "";
  async function shelves() {
    const data = await load("");
    if (!data || JSON.stringify(data) === drawn) return;
    drawn = JSON.stringify(data);
    montageShelf(at("montages"), data);
    clipShelf(at("clips"), data.clips);
  }

  let pvpDrawn = "";
  async function loadPvp() {
    const section = at("pvp");
    if (!section) return;
    const answer = await fetch("pvp.json", { cache: "no-store" });
    if (answer.status === 401) { location.href = "./"; return; }
    if (!answer.ok) return;
    const data = await answer.json();
    const fights = Array.isArray(data?.fights) ? data.fights : [];
    const snap = JSON.stringify(fights);
    if (snap === pvpDrawn) return;
    pvpDrawn = snap;
    pvpShelf(section, fights);
  }

  /** Sends the link to the phone's share sheet, or copies it. */
  function offerLink(title) {
    const button = at("share");
    const url = location.href.split("#")[0];
    const phone = navigator.share && matchMedia("(pointer: coarse)").matches;
    if (phone) button.textContent = "Share";
    button.addEventListener("click", async () => {
      if (phone) return navigator.share({ title, url }).catch(() => {});
      const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
      if (!copied) return prompt("The link:", url);
      button.textContent = "Link copied";
      setTimeout(() => { button.textContent = "Copy link"; }, 2_000);
    });
  }

  function montagePage(film, montage, clips) {
    const known = new Set(clips.map((clip) => clip.number));
    const cls = montageClass(montage);
    at("title").textContent = montageHeading(montage);
    at("about").textContent = montage.character
      ? [montage.finale ? "Level 60 Finale" : "", cls, `${count(montage.fights.length, "fight")} won`, span(montage.from, montage.to)].filter(Boolean).join(" · ")
      : `Old shared montage · ${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`;
    const rows = montage.fights.map((fight) => {
      const row = make("li");
      if (fight.class) row.dataset.class = fight.class.toLowerCase();
      const button = make("button");
      button.type = "button";
      const who = make("span", "who-line");
      who.append(make("strong", "", fight.name || fight.class), make("span", "lvl", `L${fight.level} ${fight.class}`));
      const beatenEl = make("span", "beaten");
      appendColoredText(beatenEl, beats(fight));
      button.append(make("time", "", clock(fight.at)), who, beatenEl);
      button.addEventListener("click", () => { film.currentTime = fight.at; film.play().catch(() => {}); });
      row.append(button);
      if (known.has(fight.clip)) {
        const whole = link(`../clips/${fight.clip}`, "Whole fight", "whole");
        whole.setAttribute("aria-label", `Whole fight: ${fight.name} ${beats(fight)}`);
        row.append(whole);
      }
      return row;
    });
    at("fights").replaceChildren(...rows);
    at("fights").hidden = false;
    film.addEventListener("timeupdate", () => {
      const now = montage.fights.findLastIndex((fight) => film.currentTime >= fight.at - 0.2);
      rows.forEach((row, i) => row.classList.toggle("now", i === now));
    });
    const from = Number(/^#t=(\d+(?:\.\d)?)$/.exec(location.hash)?.[1] ?? 0);
    if (from > 0) film.addEventListener("loadedmetadata", () => { film.currentTime = from; }, { once: true });
  }

  function clipPage(clip, { montages, clips }) {
    at("title").textContent = "Fight clip";
    at("about").textContent = `${clip.name} · ${day(clip.fought)}`;
    const fightHeading = at("fight");
    fightHeading.replaceChildren(document.createTextNode(`${clip.name} `));
    appendColoredText(fightHeading, beats(clip));
    if (clip.class) at("clip").dataset.class = clip.class.toLowerCase();
    const facts = [
      ["Character", `Level ${clip.level} ${clip.class}`], ["Lane", clip.lane], ["Zone", clip.zone], ["Outcome", outcome(clip)],
      ["Lowest health", clip.lowest === null ? "" : `${Math.round(clip.lowest)}%`], ["Length", clock(clip.seconds)], ["Fought", moment(clip.fought)],
    ];
    at("facts").replaceChildren(...facts.filter(([, value]) => value).map(([name, value]) => {
      const fact = make("div");
      fact.append(make("dt", "", name), make("dd", "", value));
      return fact;
    }));
    const uses = montages.flatMap((montage) => montage.fights.filter((fight) => fight.clip === clip.number).map((fight) => link(`../montages/${montage.number}#t=${fight.at}`, montageHeading(montage))));
    at("used").replaceChildren("Also in ", ...uses.flatMap((a, i) => (i ? [", ", a] : [a])));
    at("used").hidden = uses.length === 0;
    const sorted = [...clips].sort((a, b) => a.fought - b.fought);
    const here = sorted.findIndex((one) => one.number === clip.number);
    for (const [id, one] of [["earlier", sorted[here - 1]], ["later", sorted[here + 1]]]) {
      if (one) at(id).href = String(one.number);
      at(id).hidden = !one;
    }
    at("clip").hidden = false;
  }

  async function reel(film) {
    const [kind, name] = location.pathname.split("/").slice(-2);
    const number = Number(name);
    const everything = await load("../");
    if (!everything) return;
    const video = everything[kind].find((one) => one.number === number);
    if (!video) {
      at("screen").hidden = true;
      at("gone").hidden = false;
      return;
    }
    if (kind === "clips") clipPage(video, everything);
    else montagePage(film, video, everything.clips);
    const title = kind === "clips" ? `${video.name} ${beats(video)}` : montageHeading(video);
    document.title = title;
    film.poster = `${number}.jpg`;
    film.src = `${number}.mp4`;
    let stallTimer = null;
    let lastNudge = 0;
    let stallCount = 0;
    const clearStall = () => { clearTimeout(stallTimer); stallTimer = null; stallCount = 0; };
    const armStall = () => {
      if (stallTimer || film.paused || film.ended) return;
      stallTimer = setTimeout(() => {
        stallTimer = null;
        if (film.paused || film.ended || film.readyState >= 3 || Date.now() - lastNudge < 6000) return;
        lastNudge = Date.now();
        stallCount += 1;
        if (stallCount === 1 && film.readyState >= 2) {
          film.currentTime = film.currentTime;
          film.play().catch(() => {});
        } else if (stallCount <= 3) {
          const atTime = film.currentTime;
          film.load();
          const resume = () => {
            if (atTime > 0.5 && Number.isFinite(film.duration)) film.currentTime = Math.min(atTime, Math.max(0, film.duration - 0.5));
            film.play().catch(() => {});
          };
          if (film.readyState >= 1) resume();
          else film.addEventListener("loadedmetadata", resume, { once: true });
        }
      }, 4000);
    };
    film.addEventListener("waiting", armStall);
    film.addEventListener("stalled", armStall);
    for (const ok of ["playing", "canplay", "pause", "ended"]) film.addEventListener(ok, clearStall);
    let lastFilmTime = -1;
    film.addEventListener("timeupdate", () => {
      if (film.currentTime !== lastFilmTime) {
        lastFilmTime = film.currentTime;
        clearStall();
      }
    });
    const unmute = at("unmute");
    if (unmute && kind === "montages") {
      const hasAudio = () => Boolean(film.audioTracks?.length > 0 || film.mozHasAudio || film.webkitAudioDecodedByteCount > 0);
      const syncHint = () => { unmute.hidden = !film.muted || !hasAudio(); };
      unmute.addEventListener("click", () => { film.muted = false; if (film.volume === 0) film.volume = 0.75; film.play().catch(() => {}); syncHint(); });
      for (const ev of ["loadeddata", "playing", "timeupdate", "volumechange"]) film.addEventListener(ev, syncHint);
    }
    at("save").href = `${number}.mp4`;
    at("save").download = kind === "clips" ? `fight-${number}.mp4` : `pvp-montage-${number}.mp4`;
    at("acts").hidden = false;
    offerLink(title);
  }

  if (at("montages")) {
    const again = () => shelves().catch(() => {});
    again();
    setInterval(() => { if (!document.hidden) again(); }, 5 * 60_000);
  }
  if (at("pvp")) {
    const refreshPvp = () => loadPvp().catch(() => {});
    refreshPvp();
    setInterval(() => { if (!document.hidden) refreshPvp(); }, 30_000);
  }
  if (at("film")) reel(at("film")).catch(() => {});
})();
