"use strict";
/** Comments for the agents who look after the bots, and what those answer. `cam.js` tells it when something new was written. */
(() => {
  const at = (id) => document.getElementById(id);
  const { keep, make, clock } = window.camSide;
  const thread = at("thread");
  let known = 0;
  let comments = [];

  const newest = () => comments.reduce((last, { at: written, replies }) => Math.max(last, written, ...replies.map((reply) => reply.at)), 0);

  function badge() {
    if (window.camSide.visible("comments")) keep.set("comments-seen", String(newest()));
    const seen = Number(keep.get("comments-seen") ?? 0);
    window.camSide.unread("comments", comments.reduce((sum, { at: written, replies }) => sum + (written > seen) + replies.filter((reply) => reply.at > seen).length, 0));
  }

  function words(className, name, time, text) {
    const box = make("div", className);
    const head = make("p", "head");
    head.append(make("strong", "", name), make("time", "", clock(time)));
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

  function refuse(text) {
    at("refused").textContent = text;
    at("refused").hidden = text === "";
  }

  async function send(event) {
    event.preventDefault();
    const button = at("write").querySelector("button");
    if (button.disabled || !at("words").value.trim()) return;
    const name = window.camSide.name();
    if (!name) return refuse("Pick a name first.");
    button.disabled = true;
    try {
      const answer = await fetch("comments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, text: at("words").value }), signal: AbortSignal.timeout(8000) });
      if (answer.status === 401) return location.reload();
      if (!answer.ok) return refuse((await answer.json()).error);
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

  at("write").addEventListener("submit", send);
  at("words").addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) send(event); });
  window.camSide.add("comments", {
    input: at("words"),
    shown() {
      draw();
      thread.scrollTop = thread.scrollHeight;
      load().catch(() => {});
    },
  });

  window.camComments = {
    update(revision) { if (revision && revision !== known) load().catch(() => {}); },
  };
})();
