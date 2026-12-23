"use strict";
/** The viewers' chat. While it is in view one request waits at the server, so a message is here as soon as it is sent. */
(() => {
  const at = (id) => document.getElementById(id);
  const { keep, make, clock } = window.camSide;
  const list = at("lines");
  const newer = at("newer");
  const MOST_SHOWN = 200;
  /** After this long a silence, the next message says what time it is. */
  const SILENCE_MS = 15 * 60_000;
  let last = 0;
  let latest = 0;
  let line = null;
  let sending = Promise.resolve();

  const atEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  function toEnd() {
    list.scrollTop = list.scrollHeight;
    newer.hidden = true;
  }

  const empty = () => list.replaceChildren(make("li", "none", "Quiet in here. Say hello, cheer, or bet on who levels next. Only viewers read this."));

  function add(messages) {
    if (messages.length === 0) return;
    const follow = atEnd() || messages.some((message) => message.own);
    list.querySelector(".none")?.remove();
    for (const { at: sent, name, text, colour, own } of messages) {
      if (sent - latest > SILENCE_MS) list.append(make("li", "hour", clock(sent)));
      latest = sent;
      const item = make("li", own ? "own" : "");
      item.title = clock(sent);
      item.append(make("strong", `c${colour}`, name), make("span", "", text));
      list.append(item);
    }
    while (list.children.length > MOST_SHOWN) list.firstElementChild.remove();
    if (follow) toEnd();
    else newer.hidden = false;
  }

  function take(answer) {
    // The server starts at a lower number only when it has lost its file.
    if (answer.last < last) [latest, last] = [0, 0, list.replaceChildren()];
    add(answer.messages);
    last = answer.last;
    keep.set("chat-seen", String(last));
    window.camSide.unread("chat", 0);
    if (list.children.length === 0) empty();
  }

  async function listen() {
    if (line) return;
    const own = (line = new AbortController());
    let first = true;
    while (!own.signal.aborted) {
      try {
        const answer = await fetch(`chat?after=${last}${first ? "" : "&wait=1"}`, { cache: "no-store", signal: AbortSignal.any([own.signal, AbortSignal.timeout(40_000)]) });
        if (answer.status === 401) return location.reload();
        if (!answer.ok) throw new Error(String(answer.status));
        take(await answer.json());
        first = false;
      } catch {
        if (own.signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  function rest() {
    line?.abort();
    line = null;
  }

  const attend = () => (window.camSide.visible("chat") && !document.hidden ? listen() : rest());

  function refuse(text) {
    at("chat-refused").textContent = text;
    at("chat-refused").hidden = text === "";
  }

  async function deliver(message) {
    // The same key on the second try: when only the answer was lost, the message is not there twice.
    for (const wait of [0, 1500]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        const answer = await fetch("chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(message), signal: AbortSignal.timeout(8000) });
        if (answer.status === 401) return location.reload();
        if (answer.ok) return refuse("");
        if (answer.status < 500) return giveBack(message.text, (await answer.json()).error);
      } catch { /* once more */ }
    }
    giveBack(message.text, "The message did not arrive. Try again.");
  }

  function giveBack(text, why) {
    if (at("line").value === "") at("line").value = text;
    refuse(why);
  }

  at("say").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = at("line").value.trim();
    if (!text) return;
    const name = window.camSide.name();
    if (!name) return refuse("Pick a name first.");
    at("line").value = "";
    const message = { name, text, key: crypto.randomUUID() };
    // One after the other, or two quick lines could change places.
    sending = sending.then(() => deliver(message));
  });
  list.addEventListener("scroll", () => { if (atEnd()) newer.hidden = true; });
  newer.addEventListener("click", toEnd);
  document.addEventListener("visibilitychange", attend);
  window.camSide.add("chat", { input: at("line"), shown: () => { toEnd(); attend(); }, left: rest });

  window.camChat = {
    /** The number of the newest message, from every state of the show. */
    update(newest) {
      if (!Number.isFinite(newest) || line) return;
      const seen = keep.get("chat-seen");
      // Somebody who is here for the first time has missed nothing.
      if (seen === null || Number(seen) > newest) keep.set("chat-seen", String(newest));
      else window.camSide.unread("chat", newest - Number(seen));
    },
  };
})();
