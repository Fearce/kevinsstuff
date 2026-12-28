"use strict";
/** The column beside the picture: the viewers' chat and the comments for the agents, one tab each. */
(() => {
  const at = (id) => document.getElementById(id);
  const panel = at("side");
  const openers = [at("talk"), at("talk-here")];
  /** Beside the picture there is room to stay open; on a phone it covers half the page. */
  const docked = matchMedia("(min-width: 900px), (orientation: landscape) and (min-width: 640px)");
  const keep = {
    get(name) { try { return localStorage.getItem(name); } catch { return null; } },
    set(name, value) { try { localStorage.setItem(name, value); } catch { /* a private window forgets */ } },
  };
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const clock = (ms) => {
    const date = new Date(ms);
    const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
  };

  const tabs = new Map(["chat", "comments"].map((name) => [name, { button: at(`tab-${name}`), panel: at(name), input: null, unread: 0, shown: () => {}, left: () => {} }]));
  let current = keep.get("side-tab") === "comments" ? "comments" : "chat";
  let opener = null;

  function mark(button, count) {
    const badge = button.querySelector(".new");
    badge.hidden = count === 0;
    badge.textContent = count > 9 ? "9+" : String(count);
  }

  function badges() {
    let sum = 0;
    for (const { button, unread } of tabs.values()) {
      mark(button, unread);
      sum += unread;
    }
    for (const button of openers) mark(button, panel.hidden ? sum : 0);
  }

  function focus() {
    // On a phone this would push the keyboard over the picture.
    if (matchMedia("(hover: hover)").matches) (at("who").value ? tabs.get(current).input : at("who"))?.focus({ preventScroll: true });
  }

  function choose(name) {
    tabs.get(current).left();
    current = name;
    keep.set("side-tab", name);
    for (const [other, tab] of tabs) {
      tab.panel.hidden = other !== name;
      tab.button.setAttribute("aria-selected", String(other === name));
      tab.button.tabIndex = other === name ? 0 : -1;
    }
    if (!panel.hidden) tabs.get(name).shown();
  }

  function toggle(open, { from = null, quiet = false } = {}) {
    if (open !== panel.hidden) return;
    // Real full screen shows nothing but the picture. The filled window is as large and has room for this.
    if (open && document.fullscreenElement) document.exitFullscreen().then(() => window.camFill(true)).catch(() => {});
    panel.hidden = !open;
    document.body.classList.toggle("talking", open);
    for (const button of openers) button.setAttribute("aria-expanded", String(open));
    keep.set("side-open", open ? "1" : "0");
    if (open) {
      if (!quiet) opener = from;
      if (!docked.matches && !quiet) scrollTo(0, 0);
      choose(current);
      if (!quiet) focus();
    } else {
      tabs.get(current).left();
      opener?.focus({ preventScroll: true });
    }
    badges();
  }

  at("who").value = keep.get("comments-name") ?? "";
  at("who").addEventListener("change", () => keep.set("comments-name", at("who").value.trim()));
  at("who").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    tabs.get(current).input.focus();
  });
  for (const button of openers) button.addEventListener("click", () => toggle(panel.hidden, { from: button }));
  at("side-close").addEventListener("click", () => toggle(false));
  for (const [name, { button }] of tabs) {
    button.addEventListener("click", () => { choose(name); focus(); });
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      const other = name === "chat" ? "comments" : "chat";
      choose(other);
      tabs.get(other).button.focus();
    });
  }

  window.camSide = {
    keep, make, clock,
    get open() { return !panel.hidden; },
    visible: (name) => !panel.hidden && current === name,
    /** `shown` is called whenever this tab comes into view, `left` when it goes. */
    add(name, { input, shown, left = () => {} }) { Object.assign(tabs.get(name), { input, shown, left }); },
    unread(name, count) {
      tabs.get(name).unread = count;
      badges();
    },
    /** The name to write under, or nothing when there is none yet: then the field for it gets the focus. */
    name() {
      const name = at("who").value.trim();
      if (!name) at("who").focus();
      keep.set("comments-name", name);
      return name;
    },
    toggle: () => toggle(panel.hidden, { from: document.activeElement === document.body ? null : document.activeElement }),
    close: () => toggle(false),
    /** After every part is loaded: as this browser left it. */
    restore() {
      choose(current);
      if (keep.get("side-open") === "1" && docked.matches) toggle(true, { quiet: true });
    },
  };
})();
