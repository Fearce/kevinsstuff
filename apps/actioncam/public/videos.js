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
  const beats = (fight) => `beats ${all(fight.beaten.map((who) => `a ${who}`))}`;
  const outcome = ({ outcome }) => outcome.charAt(0).toUpperCase() + outcome.slice(1);

  async function load(root) {
    const answer = await fetch(`${root}montages.json`, { cache: "no-store" });
    if (answer.status === 401) { location.href = root || "./"; return null; }
    return answer.ok ? answer.json() : null;
  }

  /** What is still missing for the next montage. */
  function next({ montages, footage }) {
    if (!footage?.wanted) return null;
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

  function card(kind, video, title, facts) {
    const item = make("li");
    const go = link(`${kind}/${video.number}`);
    const cover = make("span", "cover");
    const picture = make("img");
    picture.src = `${kind}/${video.number}.jpg`;
    picture.alt = "";
    picture.loading = "lazy";
    picture.width = 960;
    picture.height = 540;
    cover.append(picture, make("span", "length", clock(video.seconds)));
    go.append(cover, make("strong", "", title), make("span", "facts", facts));
    item.append(go);
    return item;
  }

  const montageCard = (montage) => card("montages", montage, `Montage ${montage.number}`, `${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`);
  const clipCard = (clip) => card("clips", clip, `${clip.name} ${beats(clip)}`, [outcome(clip), `Lane ${clip.lane}`, clip.zone, day(clip.fought)].filter(Boolean).join(" · "));

  function grid(cards) {
    const list = make("ul");
    list.append(...cards);
    return list;
  }

  function montageShelf(section, all) {
    const words = next(all);
    section.replaceChildren(make("h2", "", "PvP montages"));
    if (all.montages.length > 0) section.append(grid(all.montages.map(montageCard)));
    if (words) section.append(words);
    section.hidden = all.montages.length === 0 && !words;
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

  let drawn = "";
  async function shelves() {
    const all = await load("");
    if (!all || JSON.stringify(all) === drawn) return;
    drawn = JSON.stringify(all);
    montageShelf(at("montages"), all);
    clipShelf(at("clips"), all.clips);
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
    at("title").textContent = `PvP montage ${montage.number}`;
    at("about").textContent = `${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`;
    const rows = montage.fights.map((fight) => {
      const row = make("li");
      const button = make("button");
      button.type = "button";
      button.append(make("time", "", clock(fight.at)), make("strong", "", fight.name || fight.class), make("span", "", `level ${fight.level} ${fight.class}`), make("span", "beaten", beats(fight)));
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
    at("fight").textContent = `${clip.name} ${beats(clip)}`;
    const facts = [
      ["Character", `Level ${clip.level} ${clip.class}`], ["Lane", clip.lane], ["Zone", clip.zone], ["Outcome", outcome(clip)],
      ["Lowest health", clip.lowest === null ? "" : `${Math.round(clip.lowest)}%`], ["Length", clock(clip.seconds)], ["Fought", moment(clip.fought)],
    ];
    at("facts").replaceChildren(...facts.filter(([, value]) => value).map(([name, value]) => {
      const fact = make("div");
      fact.append(make("dt", "", name), make("dd", "", value));
      return fact;
    }));
    const uses = montages.flatMap((montage) => montage.fights.filter((fight) => fight.clip === clip.number).map((fight) => link(`../montages/${montage.number}#t=${fight.at}`, `montage ${montage.number}`)));
    at("used").replaceChildren("Also in ", ...uses);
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
    const title = kind === "clips" ? `${video.name} ${beats(video)}` : `PvP montage ${number}`;
    document.title = title;
    film.poster = `${number}.jpg`;
    film.src = `${number}.mp4`;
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
  if (at("film")) reel(at("film")).catch(() => {});
})();
