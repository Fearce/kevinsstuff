"use strict";
(() => {
  const at = (id) => document.getElementById(id);
  const body = document.body;
  const video = at("video");
  const screen = at("screen");
  const tab = crypto.randomUUID();
  /** A page nobody looks at stops watching, so the PC at home can stop working. */
  const UNSEEN_MS = 45_000;
  /** A start takes about 15 seconds. After this long something at home is wrong. */
  const SLOW_MS = 40_000;
  const WORDS = {
    starting: ["Waking the cameras", "The show sleeps while nobody watches. It takes a few seconds."],
    slow: ["The cameras have trouble starting", "The PC at home keeps trying. The picture comes by itself, but it can take some minutes."],
    offline: ["Nobody home", "The PC with the bots is not answering. The picture comes by itself once it is back."],
    lost: ["Connection lost", "Trying again."],
    paused: ["Paused", "You were away, so the show took a break."],
    blocked: ["Ready", "Your browser wants a click first."],
  };
  let hls = null;
  let watching = true;
  let unseen = null;
  let startingSince = null;
  let timer = null;
  let lastPlayTime = -1;
  let lastProgressAt = 0;
  let nudgedAt = 0;
  let mediaErrors = 0;
  let lastMediaErrorAt = 0;
  let stallWatch = null;

  const soundWrap = at("sound-wrap");
  const soundButton = at("sound");
  const soundHint = at("sound-hint");
  const volumeInput = at("volume");
  const VOLUME_KEY = "actioncam.volume";
  const UNMUTED_KEY = "actioncam.unmuted";
  const storedVolume = (() => {
    try { const v = Number(localStorage.getItem(VOLUME_KEY)); return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0.45; } catch { return 0.45; }
  })();
  let wantsSound = (() => { try { return localStorage.getItem(UNMUTED_KEY) === "1"; } catch { return false; } })();
  let hasAudio = false;
  video.volume = storedVolume;
  if (volumeInput) volumeInput.value = String(storedVolume);

  function syncSoundUi() {
    const on = hasAudio && !video.muted && video.volume > 0;
    body.dataset.sound = on ? "on" : "muted";
    if (soundWrap) soundWrap.hidden = !hasAudio;
    if (soundButton) {
      soundButton.setAttribute("aria-pressed", String(on));
      soundButton.setAttribute("aria-label", on ? "Mute music" : "Unmute music");
      soundButton.title = on ? "Mute music (M)" : "Unmute music (M)";
    }
    if (soundHint) soundHint.hidden = !hasAudio || on || body.dataset.phase !== "live";
  }

  function setSound(on) {
    wantsSound = on;
    try { localStorage.setItem(UNMUTED_KEY, on ? "1" : "0"); } catch {}
    if (on && video.volume === 0) {
      video.volume = 0.45;
      if (volumeInput) volumeInput.value = "0.45";
      try { localStorage.setItem(VOLUME_KEY, "0.45"); } catch {}
    }
    video.muted = !on;
    syncSoundUi();
  }

  function show(phase) {
    if (body.dataset.phase === phase) return;
    body.dataset.phase = phase;
    at("live").hidden = phase !== "live";
    at("play").hidden = phase !== "blocked";
    if (WORDS[phase]) [at("title").textContent, at("text").textContent] = WORDS[phase];
    syncSoundUi();
  }

  function slowOr(phase) {
    if (phase !== "starting") { startingSince = null; return phase; }
    startingSince ??= Date.now();
    return Date.now() - startingSince > SLOW_MS ? "slow" : phase;
  }

  const native = () => !window.Hls?.isSupported() && video.canPlayType("application/vnd.apple.mpegurl") !== "";
  const attached = () => hls !== null || video.hasAttribute("src");

  function jumpLiveEdge() {
    if (hls && Number.isFinite(hls.liveSyncPosition) && hls.liveSyncPosition > 0) {
      video.currentTime = hls.liveSyncPosition;
      hls.startLoad();
    } else if (video.buffered.length > 0) {
      const end = video.buffered.end(video.buffered.length - 1);
      if (Number.isFinite(end) && end > 1.5) video.currentTime = Math.max(0, end - 1.5);
    }
    video.play().catch(() => {});
  }

  function startStallWatch() {
    clearInterval(stallWatch);
    lastPlayTime = video.currentTime;
    lastProgressAt = Date.now();
    nudgedAt = 0;
    stallWatch = setInterval(() => {
      if (!attached() || document.hidden || video.paused || body.dataset.phase === "paused" || body.dataset.phase === "blocked") {
        lastProgressAt = Date.now();
        return;
      }
      const now = Date.now();
      if (video.currentTime !== lastPlayTime) {
        lastPlayTime = video.currentTime;
        lastProgressAt = now;
        nudgedAt = 0;
        return;
      }
      const stuckMs = now - lastProgressAt;
      if (stuckMs >= 9_000) {
        restart();
        clearTimeout(timer);
        timer = setTimeout(ask, 250);
      } else if (stuckMs >= 4_500 && now - nudgedAt >= 4_500) {
        nudgedAt = now;
        jumpLiveEdge();
      }
    }, 1500);
  }

  function attach() {
    if (attached()) return;
    mediaErrors = 0;
    lastMediaErrorAt = 0;
    if (native()) {
      video.src = "live/index.m3u8";
    } else {
      hls = new window.Hls({
        liveSyncDuration: 4,
        liveMaxLatencyDuration: 14,
        maxLiveSyncPlaybackRate: 1.08,
        backBufferLength: 10,
        maxBufferLength: 16,
        manifestLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4,
        fragLoadingMaxRetry: 4,
      });
      hls.on(window.Hls.Events.ERROR, (_, problem) => {
        if (!problem.fatal) {
          if (problem.details === "bufferStalledError" && Date.now() - nudgedAt >= 4_000) {
            nudgedAt = Date.now();
            jumpLiveEdge();
          }
          return;
        }
        if (problem.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
          const now = Date.now();
          mediaErrors = now - lastMediaErrorAt < 15_000 ? mediaErrors + 1 : 1;
          lastMediaErrorAt = now;
          if (mediaErrors === 1) hls?.recoverMediaError();
          else if (mediaErrors === 2) { hls?.swapAudioCodec(); hls?.recoverMediaError(); }
          else { restart(); clearTimeout(timer); timer = setTimeout(ask, 250); }
        } else {
          restart();
          clearTimeout(timer);
          timer = setTimeout(ask, 250);
        }
      });
      hls.on(window.Hls.Events.BUFFER_CODECS, (_, codecs) => {
        hasAudio = Boolean(codecs?.audio);
        syncSoundUi();
      });
      hls.loadSource("live/index.m3u8");
      hls.attachMedia(video);
    }
    startStallWatch();
    video.muted = !wantsSound;
    syncSoundUi();
    video.play().catch((error) => {
      if (error.name === "NotAllowedError" && !video.muted) {
        video.muted = true;
        syncSoundUi();
        video.play().catch((err) => { if (err.name === "NotAllowedError") show("blocked"); });
      } else if (error.name === "NotAllowedError") {
        show("blocked");
      }
    });
  }

  function detach() {
    clearInterval(stallWatch);
    stallWatch = null;
    hls?.destroy();
    hls = null;
    hasAudio = false;
    syncSoundUi();
    video.removeAttribute("src");
    video.load();
  }

  function restart() {
    detach();
    show("starting");
  }

  /** The page was changed on the server since this one was loaded. */
  const BUILD = document.querySelector('meta[name="build"]').content;
  let renewed = null;
  try { renewed = sessionStorage.getItem("renewed-for"); } catch { /* a private window forgets */ }

  /** Loads the new page by itself, but takes nobody out of the middle of something. */
  function renew(build) {
    // Once for each build: a page that comes out of some cache must not go round in circles.
    if (!build || build === BUILD || build === renewed) return false;
    const writing = [...document.querySelectorAll("#line, #words")].some((field) => field.value.trim() !== "") || document.activeElement?.id === "who";
    if (writing || document.fullscreenElement || document.pictureInPictureElement || video.webkitDisplayingFullscreen) return false;
    try {
      sessionStorage.setItem("renewed-for", build);
      if (body.classList.contains("filled")) sessionStorage.setItem("filled", "1");
    } catch { return false; }
    watching = false;
    location.reload();
    return true;
  }

  async function ask() {
    clearTimeout(timer);
    if (!watching) return;
    let phase = "lost";
    try {
      const answer = await fetch(`state?tab=${tab}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (answer.status === 401) { location.reload(); return; }
      const state = await answer.json();
      if (!watching || renew(state.build)) return;
      phase = slowOr(state.phase);
      at("viewers").hidden = false;
      at("viewers").textContent = state.viewers === 1 ? "1 watching" : `${state.viewers} watching`;
      window.camVotes.update(state);
      window.camComments.update(state.comments);
      window.camChat.update(state.chat);
      if (phase === "live") attach();
      else if (attached()) detach();
    } catch {
      // A short gap does not stop a picture that still plays.
      if (attached() && !video.paused && video.readyState >= 3) phase = null;
    }
    // The curtain opens with the first moving picture, not before.
    if (phase && phase !== "live" && body.dataset.phase !== "blocked") show(phase);
    timer = setTimeout(ask, body.dataset.phase !== "live" ? 1000 : window.camVotes.running || window.camSide.open ? 2000 : 5000);
  }

  function pause() {
    watching = false;
    startingSince = null;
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

  video.addEventListener("loadedmetadata", () => {
    if (!hls && video.audioTracks) {
      hasAudio = video.audioTracks.length > 0;
      syncSoundUi();
    }
  });
  video.addEventListener("playing", () => { lastProgressAt = Date.now(); show("live"); });
  video.addEventListener("timeupdate", () => {
    if (video.currentTime !== lastPlayTime) {
      lastPlayTime = video.currentTime;
      lastProgressAt = Date.now();
      nudgedAt = 0;
    }
  });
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
  /** The picture takes the whole page, and everything around it goes. The browser itself stays as it is. */
  function fill(on = !body.classList.contains("filled")) {
    body.classList.toggle("filled", on);
    at("fill").setAttribute("aria-pressed", String(on));
    at("fill").setAttribute("aria-label", on ? "Back to the page" : "Fill the window");
    at("fill").title = on ? "Back to the page (Esc)" : "Fill the window (W)";
    if (on) scrollTo(0, 0);
    wake();
  }

  /** In a filled window the pointer lies on the picture: it and the buttons go when it rests. */
  let asleep = null;
  function wake() {
    body.classList.remove("still");
    clearTimeout(asleep);
    if (body.classList.contains("filled")) asleep = setTimeout(() => body.classList.add("still"), 2500);
  }

  soundButton?.addEventListener("click", () => setSound(video.muted || video.volume === 0));
  soundHint?.addEventListener("click", () => setSound(true));
  volumeInput?.addEventListener("input", () => {
    const level = Math.max(0, Math.min(1, Number(volumeInput.value)));
    video.volume = level;
    try { localStorage.setItem(VOLUME_KEY, String(level)); } catch {}
    if (level > 0 && video.muted) setSound(true);
    else syncSoundUi();
  });
  at("fill").addEventListener("click", () => fill());
  window.camFill = fill;
  addEventListener("pointermove", wake);
  addEventListener("pointerdown", wake);
  at("full").addEventListener("click", fullScreen);
  screen.addEventListener("dblclick", fullScreen);
  addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") return window.camSide.open ? window.camSide.close() : fill(false);
    if (/^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    const does = { f: fullScreen, w: () => fill(), c: window.camSide.toggle, m: () => hasAudio && setSound(video.muted || video.volume === 0) }[event.key.toLowerCase()];
    if (!does) return;
    event.preventDefault();
    does();
  });
  screen.addEventListener("pointerup", (event) => {
    if (event.pointerType === "mouse") return;
    screen.classList.add("touched");
    setTimeout(() => screen.classList.remove("touched"), 3500);
  });
  if (document.pictureInPictureEnabled) {
    at("window").hidden = false;
    at("window").addEventListener("click", () => (document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => {}));
  }
  window.camSide.restore();
  try {
    if (sessionStorage.getItem("filled")) fill(true);
    sessionStorage.removeItem("filled");
  } catch { /* a private window forgets */ }
  ask();
})();
