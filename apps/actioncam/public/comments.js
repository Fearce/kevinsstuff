"use strict";
/** The comment window. `cam.js` tells it when something new was written. */
(() => {
  const at = (id) => document.getElementById(id);
  const panel = at("comments");
  const thread = at("thread");
  const openers = [at("talk"), at("talk-here")];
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
  const when = (ms) => {
    const date = new Date(ms);
    const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
  };
  let known = 0;
  let opener = null;
  let comments = [];

  const newest = () => comments.reduce((last, { at: written, replies }) => Math.max(last, written, ...replies.map((reply) => reply.at)), 0);

  function badge() {
    const seen = Number(keep.get("comments-seen") ?? 0);
    const count = comments.reduce((sum, { at: written, replies }) => sum + (written > seen) + replies.filter((reply) => reply.at > seen).length, 0);
    for (const button of openers) {
      const mark = button.querySelector(".new");
      mark.hidden = count === 0 || !panel.hidden;
      mark.textContent = count > 9 ? "9+" : String(count);
    }
  }

  function words(className, name, time, text) {
    const box = make("div", className);
    const head = make("p", "head");
    head.append(make("strong", "", name), make("time", "", when(time)));
    box.append(head, make("p", "said", text));
    return box;
  }

  function draw() {
    const down = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
    if (comments.length === 0) {
      thread.replaceChildren(make("li", "none", "Saw something odd, or have an idea for the bots? Write it here. An agent who looks after them reads it and answers."));
    } else {
      thread.replaceChildren(...comments.map((comment) => {
        const item = make("li");
        item.append(words("", comment.name, comment.at, comment.text));
        for (const reply of comment.replies) item.append(words("answer", reply.by, reply.at, reply.text));
        if (comment.replies.length === 0) item.append(make("p", "waits", comment.agent ? `${comment.agent} has this one.` : "Waiting for an agent."));
        return item;
      }));
    }
    if (down) thread.scrollTop = thread.scrollHeight;
    if (!panel.hidden) keep.set("comments-seen", String(newest()));
    badge();
  }

  async function load() {
    const answer = await fetch("comments", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!answer.ok) return;
    const all = await answer.json();
    known = all.revision;
    comments = all.comments;
    draw();
  }

  function toggle(open, from = null) {
    if (open !== panel.hidden) return;
    // Real full screen shows nothing but the picture. The filled window is as large and has room for this.
    if (open && document.fullscreenElement) document.exitFullscreen().then(() => window.camFill(true)).catch(() => {});
    panel.hidden = !open;
    document.body.classList.toggle("talking", open);
    for (const button of openers) button.setAttribute("aria-expanded", String(open));
    if (open) {
      opener = from;
      draw();
      thread.scrollTop = thread.scrollHeight;
      load().catch(() => {});
      (at("who").value ? at("words") : at("who")).focus({ preventScroll: true });
    } else {
      opener?.focus({ preventScroll: true });
    }
  }

  function refuse(text) {
    at("refused").textContent = text;
    at("refused").hidden = text === "";
  }

  async function send(event) {
    event.preventDefault();
    const button = at("write").querySelector("button");
    if (button.disabled || !at("words").value.trim()) return;
    button.disabled = true;
    try {
      const answer = await fetch("comments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: at("who").value, text: at("words").value }), signal: AbortSignal.timeout(8000) });
      if (answer.status === 401) return location.reload();
      if (!answer.ok) return refuse((await answer.json()).error);
      keep.set("comments-name", at("who").value);
      at("words").value = "";
      refuse("");
      thread.scrollTop = thread.scrollHeight;
      load().catch(() => {});
    } catch {
      refuse("The comment did not arrive. Try again.");
    } finally {
      button.disabled = false;
    }
  }

  at("who").value = keep.get("comments-name") ?? "";
  for (const button of openers) button.addEventListener("click", () => toggle(panel.hidden, button));
  at("talk-close").addEventListener("click", () => toggle(false));
  at("write").addEventListener("submit", send);
  at("words").addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) send(event); });

  window.camComments = {
    get open() { return !panel.hidden; },
    toggle: () => toggle(panel.hidden, document.activeElement === document.body ? null : document.activeElement),
    close: () => toggle(false),
    update(revision) { if (revision && revision !== known) load().catch(() => {}); },
  };
})();
