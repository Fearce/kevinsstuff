"use strict";
(() => {
  const at = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const root = location.pathname.includes("/montages/") || location.pathname.includes("/clips/") ? "../" : "";
  const isMontagePage = /\/montages\/\d+$/.test(location.pathname);
  const montageNumber = isMontagePage ? Number(location.pathname.split("/").at(-1)) : 0;

  let data = null;
  let montagesById = new Map();

  const headingFor = (m, number) => {
    const oldFallback = m?.character ? "" : (data?.titles?.[String(number)] || "");
    const title = m?.title || data?.montageMeta?.[String(number)]?.title || oldFallback;
    const base = m?.character ? `${m.character} ${m.part || number}` : `Montage ${number}`;
    return title ? `${base}: ${title}` : base;
  };

  const creditsFor = (number, m) => {
    if (m) return Array.isArray(m.wishesUsed) ? m.wishesUsed : [];
    const meta = data?.montageMeta?.[String(number)];
    if (!meta || meta.applied === false) return [];
    return Array.isArray(meta.credits) ? meta.credits : [];
  };

  function enhanceMontageShelf() {
    const section = at("montages");
    if (!section || !data) return;
    for (const anchor of section.querySelectorAll('a[href^="montages/"]')) {
      const m = /^montages\/(\d+)$/.exec(anchor.getAttribute("href") || "");
      if (!m) continue;
      const num = Number(m[1]);
      const info = montagesById.get(num);
      const strong = anchor.querySelector("strong");
      if (strong) {
        const nextText = headingFor(info, num);
        if (strong.textContent !== nextText) strong.textContent = nextText;
      }
      const credits = creditsFor(num, info);
      let badge = anchor.querySelector(".wish-card-badge");
      if (credits.length > 0) {
        const label = `Wish by ${credits[0].by || "Anonymous viewer"}`;
        if (!badge) {
          badge = make("span", "wish-card-badge", label);
          anchor.append(badge);
        } else if (badge.textContent !== label) {
          badge.textContent = label;
        }
      } else if (badge) {
        badge.remove();
      }
    }
  }

  function enhanceMontagePage() {
    if (!isMontagePage || !data) return;
    const info = montagesById.get(montageNumber);
    const titleEl = at("title");
    const heading = headingFor(info, montageNumber);
    if (titleEl && titleEl.textContent !== heading) titleEl.textContent = heading;
    if (document.title !== heading) document.title = heading;

    const slot = at("wish-credit");
    if (!slot) return;
    const credits = creditsFor(montageNumber, info);
    if (credits.length === 0) {
      slot.hidden = true;
      return;
    }
    slot.replaceChildren(
      make("span", "wish-credit-label", "Viewer suggestion used"),
      ...credits.map((c) => {
        const line = make("span", "wish-credit-item");
        line.append(make("strong", "", c.by || "Anonymous viewer"));
        if (c.summary) line.append(make("span", "wish-credit-summary", ` — ${c.summary}`));
        return line;
      }),
    );
    slot.hidden = false;
  }

  function optSelect(id, label, options) {
    const wrap = make("label", "wish-field");
    wrap.append(make("span", "wish-label", label));
    const sel = make("select");
    sel.id = id;
    for (const [value, text] of options) sel.append(new Option(text, value));
    wrap.append(sel);
    return wrap;
  }

  function textInput(id, label, placeholder, maxLen) {
    const wrap = make("label", "wish-field");
    wrap.append(make("span", "wish-label", label));
    const input = make("input");
    input.id = id;
    input.type = "text";
    input.placeholder = placeholder;
    input.maxLength = maxLen;
    input.autocomplete = "off";
    wrap.append(input);
    return wrap;
  }

  function renderWishList(items, emptyText, isPending = false) {
    if (!items || items.length === 0) return make("p", "wish-empty", emptyText);
    const ul = make("ul", "wish-list");
    for (const item of items) {
      const li = make("li", isPending ? "wish-item pending" : "wish-item");
      const top = make("div", "wish-item-top");
      top.append(make("strong", "wish-by", item.by || "Anonymous viewer"));
      if (isPending) {
        top.append(make("span", "wish-pill warn", "Needs Kevin's approval"));
      } else if (item.status === "queued") {
        top.append(make("span", "wish-pill", `${item.remaining}/${item.duration} left`));
      } else if (item.status === "approved_permanent") {
        top.append(make("span", "wish-pill ok", "Approved"));
      } else if (item.status === "rejected_permanent") {
        top.append(make("span", "wish-pill muted", "Rejected"));
      } else {
        top.append(make("span", "wish-pill muted", "Used"));
      }
      li.append(top);
      li.append(make("p", "wish-summary", item.summary || "Montage suggestion"));
      ul.append(li);
    }
    return ul;
  }

  function renderWishesSection() {
    const section = at("wishes");
    if (!section || !data) return;

    const head = make("div", "head");
    head.append(make("h2", "", "Montage suggestions"));
    const note = make(
      "p",
      "wish-note",
      data.enabled
        ? "Harmless requests (including custom tracks and playful banter) are accepted automatically for the next 1–2 montages only, then defaults return. Permanent changes need Kevin's approval. Suggestions only adjust safe montage settings — never bots, code, or links."
        : "Viewer suggestions are currently switched off by Kevin.",
    );

    const children = [head, note];

    if (data.enabled) {
      const form = make("form", "wish-form");
      form.id = "wish-form";
      const grid = make("div", "wish-grid");
      const musicOpts = [
        ["auto", "Auto (approved rotation)"],
        ["metal", "Mood: Metal"],
        ["dnb", "Mood: Drum & Bass"],
        ["synthwave", "Mood: Synthwave"],
        ["epic", "Mood: Epic"],
        ["rock", "Mood: Rock"],
        ["industrial", "Mood: Industrial"],
        ["piano", "Mood: Piano -> Metal"],
        ...(data.music || []).map((t) => [t.file, t.label]),
      ];

      grid.append(
        textInput("wish-name", "Your name", "Optional display name", 24),
        textInput("wish-character", "Character (optional)", "e.g. Mage Misha", 40),
        textInput("wish-lane", "Featured lane (optional)", "e.g. A, C, F-2", 12),
        optSelect("wish-class", "Featured class", [["any", "Any class"], ["warrior", "Warrior"], ["paladin", "Paladin"], ["hunter", "Hunter"], ["rogue", "Rogue"], ["priest", "Priest"], ["shaman", "Shaman"], ["mage", "Mage"], ["warlock", "Warlock"], ["druid", "Druid"]]),
        optSelect("wish-duration", "Applies to", [["1", "Next 1 montage"], ["2", "Next 2 montages"]]),
        optSelect("wish-theme", "Theme", [["default", "Default"], ["classic2009", "Classic 2009"], ["clutch", "Clutch"], ["underdog", "Underdog"], ["arena", "Arena"], ["raidboss", "Raid boss"], ["chill", "Chill"], ["chaos", "Chaos"]]),
        optSelect("wish-fights", "Fight focus", [["best", "Default (best)"], ["clutch", "Low-HP clutches"], ["upsets", "Level upsets"], ["outnumbered", "1v2+ outnumbered"], ["fast", "Quick kills"], ["flawless", "Flawless wins"], ["newest", "Newest"], ["oldest", "Oldest"]]),
        optSelect("wish-foe", "Prefer enemy class", [["any", "Any"], ["warrior", "Warrior"], ["paladin", "Paladin"], ["hunter", "Hunter"], ["rogue", "Rogue"], ["priest", "Priest"], ["shaman", "Shaman"], ["mage", "Mage"], ["warlock", "Warlock"], ["druid", "Druid"]]),
        optSelect("wish-order", "Order", [["progression", "Level progression (default)"], ["dramatic", "Dramatic arc"], ["chronological", "Chronological"], ["reverse", "Newest first"], ["escalating", "Best fight last"]]),
        optSelect("wish-pace", "Pace", [["normal", "Normal"], ["fast", "Fast"], ["hype", "Hype"], ["relaxed", "Relaxed"]]),
        optSelect("wish-length", "Length (4–10 min)", [["default", "Default (~7m)"], ["short", "Shorter (4–6m)"], ["long", "Longer (8–10m)"]]),
        optSelect("wish-effects", "Effects", [["standard", "Standard"], ["minimal", "Minimal"], ["heavy", "Heavy"], ["retro", "Retro 2009"], ["clean", "Clean"]]),
        optSelect("wish-look", "Look", [["default", "Default"], ["warm", "Warm"], ["frost", "Frost"], ["fel", "Fel green"], ["shadow", "Shadow"], ["gold", "Gold"], ["noir", "Noir"]]),
        optSelect("wish-music", "Approved music", musicOpts),
        textInput("wish-title", "Title idea (optional)", "Short & clean subtitle", 42),
        textInput("wish-text", "Quick note (optional)", "Parsed into safe settings only", 300),
      );
      const submitRow = make("div", "wish-actions");
      const btn = make("button", "wish-submit", "Send suggestion");
      btn.type = "submit";
      const status = make("p", "wish-status");
      status.id = "wish-status";
      status.setAttribute("role", "status");
      status.hidden = true;
      submitRow.append(btn, status);
      form.append(grid, submitRow);

      const savedName = window.camSide?.name?.() || "";
      if (savedName) {
        const nameInput = grid.querySelector("#wish-name");
        if (nameInput && !nameInput.value) nameInput.value = savedName;
      }

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        btn.disabled = true;
        status.hidden = true;
        const rawSettings = {
          character: at("wish-character")?.value || "",
          lane: at("wish-lane")?.value || "",
          class: at("wish-class")?.value || "any",
          theme: at("wish-theme")?.value || "default",
          fights: at("wish-fights")?.value || "best",
          foe: at("wish-foe")?.value || "any",
          order: at("wish-order")?.value || "progression",
          pace: at("wish-pace")?.value || "normal",
          length: at("wish-length")?.value || "default",
          effects: at("wish-effects")?.value || "standard",
          look: at("wish-look")?.value || "default",
          music: at("wish-music")?.value || "auto",
          title: at("wish-title")?.value || "",
        };
        const skipDefaults = { class: "any", theme: "default", fights: "best", foe: "any", order: "progression", pace: "normal", length: "default", effects: "standard", look: "default", music: "auto" };
        const settings = Object.fromEntries(
          Object.entries(rawSettings).filter(([k, v]) => v && v !== skipDefaults[k]),
        );
        const payload = {
          name: at("wish-name")?.value || "",
          duration: Number(at("wish-duration")?.value || 1),
          text: at("wish-text")?.value || "",
          settings,
        };
        try {
          const resp = await fetch(`${root}wishes`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const body = await resp.json().catch(() => ({}));
          status.textContent = body.message || (resp.ok ? "Suggestion received." : "Could not submit suggestion.");
          status.className = resp.ok ? "wish-status ok" : "wish-status bad";
          status.hidden = false;
          if (resp.ok) {
            if (at("wish-text")) at("wish-text").value = "";
            if (at("wish-title")) at("wish-title").value = "";
            if (at("wish-lane")) at("wish-lane").value = "";
            if (at("wish-character")) at("wish-character").value = "";
            for (const [id, def] of [
              ["wish-duration", "1"], ["wish-class", "any"], ["wish-theme", "default"], ["wish-fights", "best"],
              ["wish-foe", "any"], ["wish-order", "progression"], ["wish-pace", "normal"], ["wish-length", "default"],
              ["wish-effects", "standard"], ["wish-look", "default"], ["wish-music", "auto"],
            ]) {
              if (at(id)) at(id).value = def;
            }
            await refresh();
          }
        } catch {
          status.textContent = "Could not reach the server. Try again.";
          status.className = "wish-status bad";
          status.hidden = false;
        } finally {
          btn.disabled = false;
        }
      });
      children.push(form);
    }

    const cols = make("div", "wish-cols");
    const qBox = make("div", "wish-box");
    qBox.append(make("h3", "", "Queued for next montages"), renderWishList(data.queue, "No active suggestions yet — defaults apply."));
    const pBox = make("div", "wish-box");
    pBox.append(make("h3", "", "Waiting for Kevin's approval"), renderWishList(data.pending, "Nothing waiting for approval.", true));
    cols.append(qBox, pBox);
    children.push(cols);

    if (Array.isArray(data.recent) && data.recent.length > 0) {
      const rBox = make("div", "wish-box wish-recent");
      rBox.append(make("h3", "", "Recent & decided"), renderWishList(data.recent.slice(0, 6), ""));
      children.push(rBox);
    }

    section.replaceChildren(...children);
    section.hidden = false;
  }

  async function refresh() {
    try {
      const [wRes, mRes] = await Promise.all([
        fetch(`${root}wishes.json`, { cache: "no-store" }),
        fetch(`${root}montages.json`, { cache: "no-store" }),
      ]);
      if (wRes.status === 401 || mRes.status === 401) return;
      if (wRes.ok) data = await wRes.json();
      if (mRes.ok) {
        const mData = await mRes.json();
        montagesById = new Map((mData.montages || []).map((m) => [m.number, m]));
      }
      enhanceMontageShelf();
      enhanceMontagePage();
      const hasForm = Boolean(at("wish-form"));
      if (at("wishes") && data && (!at("wishes").querySelector(".wish-cols") || hasForm !== Boolean(data.enabled))) {
        renderWishesSection();
      } else if (at("wishes") && data) {
        const cols = at("wishes").querySelector(".wish-cols");
        if (cols) {
          const qBox = make("div", "wish-box");
          qBox.append(make("h3", "", "Queued for next montages"), renderWishList(data.queue, "No active suggestions yet — defaults apply."));
          const pBox = make("div", "wish-box");
          pBox.append(make("h3", "", "Waiting for Kevin's approval"), renderWishList(data.pending, "Nothing waiting for approval.", true));
          cols.replaceChildren(qBox, pBox);
        }
        const recentWrap = at("wishes").querySelector(".wish-recent");
        if (Array.isArray(data.recent) && data.recent.length > 0 && recentWrap) {
          recentWrap.replaceChildren(make("h3", "", "Recent & decided"), renderWishList(data.recent.slice(0, 6), ""));
        }
      }
    } catch { /* silent retry on next poll */ }
  }

  // Keep montage titles and credit badges synced whenever videos.js re-renders.
  const montagesEl = at("montages");
  if (montagesEl) {
    new MutationObserver(() => enhanceMontageShelf()).observe(montagesEl, { childList: true, subtree: true });
  }
  const titleEl = at("title");
  if (isMontagePage && titleEl) {
    new MutationObserver(() => enhanceMontagePage()).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
})();
