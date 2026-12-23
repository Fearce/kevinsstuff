"use strict";
(() => {
  const at = (id) => document.getElementById(id);
  const body = document.body;
  const video = at("video");
  const screen = at("screen");
  const tab = crypto.randomUUID();
  /** A page nobody looks at stops watching, so the PC at home can stop working. */
  const UNSEEN_MS = 45_000;
  const WORDS = {
    starting: ["Waking the cameras", "The show sleeps while nobody watches. It takes a few seconds."],
    offline: ["Nobody home", "The PC with the bots is not answering. The picture comes by itself once it is back."],
    lost: ["Connection lost", "Trying again."],
    paused: ["Paused", "You were away, so the show took a break."],
    blocked: ["Ready", "Your browser wants a click first."],
  };
  let hls = null;
  let watching = true;
  let unseen = null;
  let timer = null;

  function show(phase) {
    if (body.dataset.phase === phase) return;
    body.dataset.phase = phase;
    at("live").hidden = phase !== "live";
    at("play").hidden = phase !== "blocked";
    if (WORDS[phase]) [at("title").textContent, at("text").textContent] = WORDS[phase];
  }

  const native = () => !window.Hls?.isSupported() && video.canPlayType("application/vnd.apple.mpegurl") !== "";
  const attached = () => hls !== null || video.hasAttribute("src");

  function attach() {
    if (attached()) return;
    if (native()) {
      video.src = "live/index.m3u8";
    } else {
      hls = new window.Hls({ liveSyncDuration: 3, liveMaxLatencyDuration: 10, maxLiveSyncPlaybackRate: 1.08, backBufferLength: 8, maxBufferLength: 12, manifestLoadingMaxRetry: 2 });
      hls.on(window.Hls.Events.ERROR, (_, problem) => {
        if (!problem.fatal) return;
        if (problem.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls?.recoverMediaError();
        else restart();
      });
      hls.loadSource("live/index.m3u8");
      hls.attachMedia(video);
    }
    video.play().catch((error) => { if (error.name === "NotAllowedError") show("blocked"); });
  }

  function detach() {
    hls?.destroy();
    hls = null;
    video.removeAttribute("src");
    video.load();
  }

  function restart() {
    detach();
    show("starting");
  }

  const short = (value) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value)));
  function coins(copper) {
    const all = Math.abs(Math.round(copper));
    const sign = copper < 0 ? "-" : "";
    return all >= 10_000 ? `${sign}${Math.floor(all / 10_000)}g ${Math.floor(all / 100) % 100}s` : all >= 100 ? `${sign}${Math.floor(all / 100)}s` : `${sign}${all}c`;
  }

  function drawCast(lanes) {
    at("cast").replaceChildren(...lanes.map((lane) => {
      const row = document.createElement("li");
      const name = document.createElement("strong");
      const facts = document.createElement("span");
      name.textContent = lane.name;
      facts.textContent = [lane.level && `level ${lane.level}`, lane.xpHour !== null && `${short(lane.xpHour)} XP/h`, lane.copperHour !== null && `${coins(lane.copperHour)}/h`].filter(Boolean).join(" · ");
      row.append(name, facts);
      return row;
    }));
  }

  async function ask() {
    clearTimeout(timer);
    if (!watching) return;
    let phase = "lost";
    try {
      const answer = await fetch(`state?tab=${tab}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (answer.status === 401) { location.reload(); return; }
      const state = await answer.json();
      if (!watching) return;
      phase = state.phase;
      at("viewers").hidden = false;
      at("viewers").textContent = state.viewers === 1 ? "1 watching" : `${state.viewers} watching`;
      drawCast(state.show?.lanes ?? []);
      if (phase === "live") attach();
      else if (attached()) detach();
    } catch {
      // A short gap does not stop a picture that still plays.
      if (attached() && !video.paused && video.readyState >= 3) phase = null;
    }
    // The curtain opens with the first moving picture, not before.
    if (phase && phase !== "live" && body.dataset.phase !== "blocked") show(phase);
    timer = setTimeout(ask, body.dataset.phase === "live" ? 5000 : 1000);
  }

  function pause() {
    watching = false;
    clearTimeout(timer);
    navigator.sendBeacon(`state?tab=${tab}&leave=1`);
    detach();
    show("paused");
  }

  function resume() {
    clearTimeout(unseen);
    if (watching) return;
    watching = true;
    show("starting");
    ask();
  }

  video.addEventListener("playing", () => show("live"));
  video.addEventListener("ended", restart);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return resume();
    // In its small window the picture is still being looked at.
    if (!document.pictureInPictureElement) unseen = setTimeout(pause, UNSEEN_MS);
  });
  document.addEventListener("leavepictureinpicture", () => { if (document.hidden) unseen = setTimeout(pause, UNSEEN_MS); }, true);
  addEventListener("pagehide", () => navigator.sendBeacon(`state?tab=${tab}&leave=1`));
  addEventListener("pageshow", (event) => { if (event.persisted) { watching = false; resume(); } });
  at("play").addEventListener("click", () => video.play().catch(() => {}));

  function fullScreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (screen.requestFullscreen) screen.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.();
  }
  at("full").addEventListener("click", fullScreen);
  screen.addEventListener("dblclick", fullScreen);
  addEventListener("keydown", (event) => { if (event.key.toLowerCase() === "f" && !event.ctrlKey && !event.metaKey && !event.altKey) fullScreen(); });
  screen.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse") return;
    screen.classList.add("touched");
    setTimeout(() => screen.classList.remove("touched"), 3500);
  });
  if (document.pictureInPictureEnabled) {
    at("window").hidden = false;
    at("window").addEventListener("click", () => (document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => {}));
  }
  ask();
})();
