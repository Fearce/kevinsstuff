"use strict";
(() => {
  const at = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const all = (things) => (things.length > 1 ? `${things.slice(0, -1).join(", ")} and ${things.at(-1)}` : things.join(""));
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const day = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const span = (from, to) => (day(from) === day(to) ? day(from) : `${day(from)} to ${day(to)}`);

  async function load(root) {
    const answer = await fetch(`${root}montages.json`, { cache: "no-store" });
    if (answer.status === 401) { location.href = root || "./"; return null; }
    return answer.ok ? answer.json() : null;
  }

  /** What is still missing for the next one. */
  function next({ montages, footage }) {
    if (!footage?.wanted) return null;
    const minutes = Math.round(footage.wanted / 60);
    const box = make("div", "next");
    const share = Math.min(1, footage.seconds / footage.wanted);
    const words = footage.fights === 0
      ? `A fight goes in when a bot beats another player. ${montages.length === 0 ? "The first montage" : "The next one"} is cut once they fill ${minutes} minutes.`
      : `Next montage: ${count(footage.fights, "fight")} won, ${clock(footage.seconds)} of ${minutes}:00 filmed.`;
    box.append(make("p", "", words));
    if (footage.fights > 0) {
      const bar = make("progress");
      bar.max = 1;
      bar.value = share;
      bar.setAttribute("aria-label", "Filmed for the next montage");
      box.append(bar);
    }
    return box;
  }

  function card(montage) {
    const item = make("li");
    const link = make("a");
    link.href = `montages/${montage.number}`;
    const cover = make("span", "cover");
    const picture = make("img");
    picture.src = `montages/${montage.number}.jpg`;
    picture.alt = "";
    picture.loading = "lazy";
    picture.width = 960;
    picture.height = 540;
    cover.append(picture, make("span", "length", clock(montage.seconds)));
    link.append(cover, make("strong", "", `Montage ${montage.number}`), make("span", "facts", `${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`));
    item.append(link);
    return item;
  }

  async function shelf(section) {
    const all = await load("");
    if (!all) return;
    const words = next(all);
    if (all.montages.length === 0 && !words) return;
    section.replaceChildren(make("h2", "", "PvP montages"));
    if (all.montages.length > 0) {
      const list = make("ul");
      list.append(...all.montages.map(card));
      section.append(list);
    }
    if (words) section.append(words);
    section.hidden = false;
  }

  async function reel(film) {
    const number = Number(location.pathname.split("/").at(-1));
    const montage = (await load("../"))?.montages.find((one) => one.number === number);
    if (!montage) { location.href = "../"; return; }
    document.title = at("title").textContent = `PvP montage ${number}`;
    at("about").textContent = `${count(montage.fights.length, "fight")} won · ${span(montage.from, montage.to)}`;
    film.poster = `${number}.jpg`;
    film.src = `${number}.mp4`;
    at("save").href = `${number}.mp4`;
    at("save").download = `pvp-montage-${number}.mp4`;
    const rows = montage.fights.map((fight) => {
      const row = make("li");
      const button = make("button");
      button.type = "button";
      const who = make("strong", "", fight.name || fight.class);
      button.append(make("time", "", clock(fight.at)), who, make("span", "", `level ${fight.level} ${fight.class}`), make("span", "beaten", `beats ${all(fight.beaten.map((who) => `a ${who}`))}`));
      button.addEventListener("click", () => { film.currentTime = fight.at; film.play().catch(() => {}); });
      row.append(button);
      return row;
    });
    at("fights").replaceChildren(...rows);
    film.addEventListener("timeupdate", () => {
      const now = montage.fights.findLastIndex((fight) => film.currentTime >= fight.at - 0.2);
      rows.forEach((row, i) => row.classList.toggle("now", i === now));
    });
  }

  if (at("montages")) {
    const again = () => shelf(at("montages")).catch(() => {});
    again();
    setInterval(() => { if (!document.hidden) again(); }, 5 * 60_000);
  }
  if (at("film")) reel(at("film")).catch(() => {});
})();
