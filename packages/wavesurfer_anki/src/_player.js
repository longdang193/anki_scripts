// _player.js (flip-safe: hard kill previous audio on side change + stable init)
// Public API unchanged: window.playPause, window.stopPlayback, window.resetRegion,
// window.setSpeed, window.loadNewAudio

import WaveSurfer from "./_7.10.1_wavesurfer.esm.min.js";
import RegionsPlugin from "./_7.10.1-regions.esm.min.js";

/* ------------------------------ Utilities ------------------------------ */

const $ = (id) => document.getElementById(id);

function findActivePlayerRoot() {
  const candidates = [...document.querySelectorAll("#waveform")]
    .filter((el) => el.isConnected);
  const waveform = candidates[candidates.length - 1];
  return waveform?.closest("#playerContainer") || null;
}

// Keep the readiness budget in milliseconds so it does not depend on frame rate.
const WAVE_READINESS_MS = 2000;
function watchWaveReadiness(check, target, onCancel) {
  const update = () => check(false, stop);
  const resize = target && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
  const needsLayoutFallback = target && !resize;
  const mutations = typeof MutationObserver === "function" ? new MutationObserver((records) => {
    if (records.some((record) => record.type === "childList" || record.target.contains(target))) update();
  }) : null;
  const attributes = needsLayoutFallback ? { attributeFilter: ["class", "style", "hidden"] } : {};
  mutations?.observe(document.documentElement, { childList: true, subtree: true, ...attributes });
  resize?.observe(target);
  const onStylesheetLoad = ({ target: link }) => {
    if (link?.localName === "link" && link.rel.toLowerCase().split(/\s+/).includes("stylesheet")) update();
  };
  if (needsLayoutFallback) {
    addEventListener("resize", update);
    // A linked sheet's network completion can change layout without a DOM
    // mutation or window resize. Its load event does not bubble.
    document.addEventListener("load", onStylesheetLoad, true);
  }
  // Only legacy engines without MutationObserver need a short bounded poll.
  const poll = mutations ? null : setInterval(update, 100);
  const deadline = setTimeout(() => {
    check(true, stop);
    if (!mutations) stop();
  }, WAVE_READINESS_MS);
  let stopped = false;

  function stop(cancelled = true) {
    if (stopped) return;
    stopped = true;
    mutations?.disconnect();
    if (poll !== null) clearInterval(poll);
    resize?.disconnect();
    if (needsLayoutFallback) {
      removeEventListener("resize", update);
      document.removeEventListener("load", onStylesheetLoad, true);
    }
    clearTimeout(deadline);
    if (window.__ankiWavePendingReadiness === stop) window.__ankiWavePendingReadiness = null;
    if (cancelled) onCancel?.();
  }
  window.__ankiWavePendingReadiness = stop;
  update();
}

function rafThrottle(fn) {
  let rafId = 0;
  return function throttled(...args) {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; fn(...args); });
  };
}

const norm = (v) => (v == null ? "" : String(v).trim());

function parseTime(raw) {
  const s = norm(raw).toLowerCase();
  if (!s) return NaN;
  if (s.endsWith("s")) return parseFloat(s.slice(0, -1));
  if (s.includes(":")) {
    const p = s.split(":").map(Number);
    return p.length === 2 ? p[0] * 60 + p[1] :
           p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] :
           NaN;
  }
  return parseFloat(s);
}

const RE_MARKS = /\d+(?::\d+){1,2}(?:\.\d+)?s?|\d+(?:\.\d+)?s?/gi;
function parseMarkList(raw) {
  const s = norm(raw);
  if (!s) return [];
  const out = [];
  RE_MARKS.lastIndex = 0;
  for (const token of s.match(RE_MARKS) || []) {
    const v = parseTime(token);
    if (!Number.isNaN(v)) out.push(v);
  }
  if (!out.length) return out;
  out.sort((a, b) => a - b);
  // unique in-place
  let w = 1;
  for (let i = 1; i < out.length; i++) if (out[i] !== out[i - 1]) out[w++] = out[i];
  out.length = w;
  return out;
}
const parsePauseMarks = parseMarkList;

const nowMs = () => (performance?.now?.() ?? Date.now());
const HIDDEN_REGION_COLOR = "hsla(400,100%,30%,0.18)";

/* ------------------------------ Environment ------------------------------ */

const isAndroid = /Android/i.test(navigator.userAgent);
const isMobile  = matchMedia("(pointer:coarse)").matches;
const isNarrow  = matchMedia("(max-width: 768px)").matches;
const isFileBackedPage = typeof location !== "undefined" && location.protocol === "file:";
const useLocalMediaLoader = isAndroid || isFileBackedPage;

/* ------------------------------ URL cleaning ------------------------------ */

const cleanAudioUrl = (raw) =>
  norm(raw)
    .replace(/^\[sound:/i, "")
    .replace(/\]$/, "")
    .replace(/^['"]|['"]$/g, "")
    .trim();

const isLikelyAudio = (url) => /\.(mp3|m4a|aac|wav|ogg|oga|flac|webm)$/i.test(url);

function loadWaveformSource(ws, url, { isActive = () => true, registerCancel } = {}) {
  let resolvedUrl;
  try {
    resolvedUrl = new URL(url, document.baseURI).href;
  } catch {
    return ws.load(url);
  }

  let unregisterCancel;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    unregisterCancel = registerCancel?.(() => {
      if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
    });
    xhr.open("GET", resolvedUrl, true);
    xhr.responseType = "blob";
    xhr.onload = () => {
      const response = xhr.response;
      const localFileLoaded = xhr.status === 0 && response instanceof Blob && response.size > 0;
      if ((xhr.status >= 200 && xhr.status < 300) || localFileLoaded) {
        resolve(response);
      } else {
        reject(new Error(`Failed to load waveform audio: ${xhr.status} ${resolvedUrl}`));
      }
    };
    xhr.onerror = () => reject(new Error(`Failed to load waveform audio: ${resolvedUrl}`));
    xhr.onabort = () => reject(Object.assign(new Error(`Aborted waveform audio load: ${resolvedUrl}`), { name: "AbortError" }));
    xhr.send();
  })
    // Once the request has settled, the cancellation closure must no longer
    // retain the XHR (and its potentially large response Blob) for this card.
    .finally(() => unregisterCancel?.())
    .then((blob) => {
      if (!isActive()) return;
      return ws.loadBlob(blob);
    })
    .catch((error) => {
      if (!isActive() || error?.name === "AbortError") return;
      console.warn("[player] Waveform Blob load failed; retrying WaveSurfer URL loader", error);
      return ws.load(url);
    });
}

/* ------------------------------ Global kill switch ------------------------------ */

// Maintain a registry of any player instances so a new side can nuke the old ones.
window.__ankiWaveRegistry ??= new Set();
window.__ankiWaveRegistryObserver ??= null;
function ensureWaveRegistryObserver() {
  if (window.__ankiWaveRegistryObserver || typeof MutationObserver === "undefined" || !document.body) return;
  const observer = new MutationObserver(() => {
    for (const item of Array.from(window.__ankiWaveRegistry)) {
      if (!item.container?.isConnected) item.cleanup?.();
    }
    if (!window.__ankiWaveRegistry.size) {
      observer.disconnect();
      window.__ankiWaveRegistryObserver = null;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.__ankiWaveRegistryObserver = observer;
}
function killAllOtherPlayers(currentToken = null) {
  // Stop/detach every WaveSurfer we know about.
  for (const item of Array.from(window.__ankiWaveRegistry)) {
    if (currentToken && item.token === currentToken) continue;
    try {
      item.cleanup?.();
    } catch {}
    if (window.__ankiWaveRegistry.has(item)) {
      try { item.ws?.unAll(); item.ws?.destroy(); } catch {}
      try { item.audio?.pause?.(); } catch {}
      window.__ankiWaveRegistry.delete(item);
    }
  }
}

/* ------------------------------ Main ------------------------------ */

export default function initPlayer(userCfg = {}) {
  // Token to identify this instance
  const token = Math.random().toString(36).slice(2);

  // Generation marker to ignore late async events from older inits
  let activeGen = (window.__ankiWaveGen || 0) + 1;
  window.__ankiWaveGen = activeGen;
  const isActive = () => activeGen === window.__ankiWaveGen;

  // On any init, first kill everything else immediately (front/back flip case).
  // Do not suppress this init: Anki can replace card DOM while an earlier boot is
  // still waiting for DOMContentLoaded.
  window.__ankiWavePendingReadiness?.();
  killAllOtherPlayers(token);

  // Anki can invoke the new card script while the previous card's DOM is still
  // present. Let the replacement settle before binding WaveSurfer to elements.
  if (!userCfg.__ankiWaveDomReady) {
    requestAnimationFrame(() => {
      if (!isActive()) return;
      requestAnimationFrame(() => {
        if (!isActive()) return;
        initPlayer({ ...userCfg, __ankiWaveDomReady: true });
      });
    });
    return;
  }

  /* ---------- Inputs ---------- */
  const audioUrlRaw = norm(userCfg.wave);
  if (!audioUrlRaw) { console.warn("[player] Missing {{wave}} value"); return; }

  const audioUrl = cleanAudioUrl(audioUrlRaw);
  if (!audioUrl)  { console.error("[player] Cleaned audio URL is empty. Raw:", audioUrlRaw); return; }
  if (!isLikelyAudio(audioUrl)) { console.warn("[player] URL may not be audio:", audioUrl); }

  const tStart01 = parseTime(userCfg.start01);
  const tEnd01   = parseTime(userCfg.end01);
  const tStart02 = parseTime(userCfg.start02);
  const initialRate = Number.isFinite(Number(userCfg.initialRate)) ? Number(userCfg.initialRate) : 1;
  const regionPadding = Math.max(0, Number(userCfg.regionPadding) || 0);
  const skipBackwardSeconds = Math.max(0, Number(userCfg.skipBackwardSeconds) || 3);
  const keyboard = {
    skipBackward: "g",
    prevMark: "h",
    skipForward: "j",
    playPause: "k",
    longBack: ["p"],
    ...(userCfg.keyboard || {}),
  };
  const playPauseKeys = new Set([keyboard.playPause, "7"]);
  const playPauseKeyCodes = new Set(["Digit7", "Numpad7"]);
  const playPauseKeyNumbers = new Set([55, 103]);
  const longBackKeys = new Set(Array.isArray(keyboard.longBack) ? keyboard.longBack : [keyboard.longBack]);

  const timeStart  = Number.isNaN(tStart01) ? 0 : Math.max(0, tStart01);
  const timeEndRaw = !Number.isNaN(tEnd01) ? tEnd01 : (!Number.isNaN(tStart02) ? tStart02 : null);

  const pauseMarksRequested = parsePauseMarks(userCfg.pauseMarks);
  const timeMarksRequested = parseMarkList(userCfg.timeMarks);
  const stopMarksRequested = [...new Set([...pauseMarksRequested, ...timeMarksRequested])]
    .sort((a, b) => a - b);
  const ENABLE_PAUSE_MARKS = stopMarksRequested.length > 0;

  /* ---------- DOM ---------- */
  const playerRoot      = findActivePlayerRoot();
  const queryPlayerEl   = (id) => playerRoot?.querySelector(`#${id}`) || null;
  const playerContainer = playerRoot;
  const wfContainer     = playerRoot?.querySelector("#waveform") || null;
  const timestampEl     = queryPlayerEl("timestamp");
  const playPauseBtn    = queryPlayerEl("playPauseButton");
  const prevMarkBtn     = queryPlayerEl("prevMarkButton");
  const stopBtn         = queryPlayerEl("stopButton");
  const skipBackwardBtn = queryPlayerEl("skipBackwardButton");
  const resetRegionBtn  = queryPlayerEl("resetRegionButton");

  if (!wfContainer) {
    watchWaveReadiness((expired, stop) => {
      if (!isActive()) { stop(); return; }
      if (findActivePlayerRoot()) {
        stop();
        initPlayer(userCfg);
      } else if (expired) {
        stop();
        console.warn("[player] #waveform not found after deferred card initialization");
      }
    });
    return;
  }

  if (timestampEl) timestampEl.textContent = "0.0";

  /* ---------- Tunables ---------- */
  const CLICK_GRACE_SEC     = 0.03;
  const DESKTOP_SUPPRESS_MS = 140;
  const MOBILE_SUPPRESS_MS  = 220;
  const EPS_END             = 0.02;
  const MOBILE_EPS          = 0.06;
  const NUDGE_BEFORE        = 0.006;
  const NUDGE_AFTER         = 0.015;
  const CATCH_EPS           = 0.025;

  /* ---------- State ---------- */
  const S = {
    ws: null, regions: null, region: null,
    audio: null,
    duration: 0, rate: 1,
    pixelRatio: Math.min((window.devicePixelRatio || 1), (isNarrow ? 1 : 1.5)),

    pauseMarks: [], timeMarks: [], nextPauseIdx: 0,

    timer: 0, parkedAtEnd: false, isResetting: false,
    userSeeking: false, wantAutoPlayOnClick: false,
    suppressPausesUntil: 0,

    pausedAtMark: false,
    lastPausedMark: null,
    cleanups: [],
    waveCleanups: [],
    _reloadWave: null,
    _ensureWaveformLoaded: null,
    waveformReady: false,
  };

  /* ---------- Small helpers ---------- */

  function clearTimer() { if (S.timer) { clearTimeout(S.timer); S.timer = 0; } }
  const regionEnd = () => (S.region?.end ?? S.duration);
  const safeRegionEnd = (dur) =>
    timeEndRaw !== null && timeEndRaw < dur
      ? timeEndRaw
      : Math.max(timeStart, dur - regionPadding);
  const suppressPauseDurationMs = () => (isMobile ? MOBILE_SUPPRESS_MS : DESKTOP_SUPPRESS_MS);
  const regionStart = () => (S.region?.start ?? 0);

  function addCleanup(fn) {
    S.cleanups.push(fn);
    return fn;
  }

  function addWaveCleanup(fn) {
    S.waveCleanups.push(fn);
    return () => {
      const index = S.waveCleanups.indexOf(fn);
      if (index >= 0) S.waveCleanups.splice(index, 1);
    };
  }

  function drainCleanups(cleanups) {
    while (cleanups.length) {
      const cleanup = cleanups.pop();
      try { cleanup?.(); } catch {}
    }
  }

  const isCurrentCard = () => isActive() && wfContainer.isConnected;
  const isCurrentWave = (ws) => isCurrentCard() && S.ws === ws;

  function playSafe(ws) {
    if (!ws || !isCurrentWave(ws)) return;
    const p = ws.play?.();
    if (p && p.catch) p.catch(() => {});
  }

  function setPlayhead(t) {
    const ws = S.ws; if (!ws) return;
    const media = S.audio || ws.getMediaElement?.();
    if (media && isMobile) {
      try { media.currentTime = t; void media.currentTime; return; } catch {}
    }
    if (media && typeof media.fastSeek === "function") {
      try { media.fastSeek(t); return; } catch {}
    }
    if (typeof ws.setTime === "function") { ws.setTime(t); return; }
    ws.seekTo(S.duration ? t / S.duration : 0);
  }

  function pauseThenSnap(t) {
    const ws = S.ws; if (!ws) return;
    clearTimer();
    if (ws.isPlaying()) {
      ws.pause();
      requestAnimationFrame(() => { if (isCurrentWave(ws)) setPlayhead(t); });
    } else {
      setPlayhead(t);
    }
  }

  function resetMarkFlags() { S.pausedAtMark = false; S.lastPausedMark = null; }
  function preservePitch(media) {
    if (media) {
      media.preservesPitch = true;
      media.mozPreservesPitch = true;
      media.webkitPreservesPitch = true;
    }
  }

  function restartFrom(startTime, schedule = true) {
    const ws = S.ws;
    if (!ws) return;

    pauseThenSnap(startTime);
    S.parkedAtEnd = false;
    resetMarkFlags();
    setNextPauseIdxFrom(startTime, true);
    requestAnimationFrame(() => playSafe(ws));
    if (schedule) scheduleNextPause();
  }

  function resumeAfterMark() {
    if (!S.pausedAtMark) return false;

    const st = regionStart();
    const en = regionEnd();
    const after = Math.min(en - 0.001, Math.max(st, (S.lastPausedMark ?? 0) + NUDGE_AFTER));
    pauseThenSnap(after);
    resetMarkFlags();
    S.suppressPausesUntil = nowMs() + suppressPauseDurationMs();
    setNextPauseIdxFrom(after, false, CLICK_GRACE_SEC);
    const ws = S.ws;
    requestAnimationFrame(() => playSafe(ws));
    scheduleNextPause();
    return true;
  }

  /* ---------- Mark helpers ---------- */
  function firstMark(arr, t, mode) {
    let lo = 0, hi = arr.length;
    const eps = 1e-9;
    const cmp = mode === "gt" ? (x, y) => x > y + eps : (x, y) => x >= y - eps;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cmp(arr[mid], t)) hi = mid; else lo = mid + 1; }
    return lo;
  }
  function setNextPauseIdxFrom(t, strictlyGT = true, graceSec = 0) {
    const arr = S.pauseMarks;
    if (!arr.length) { S.nextPauseIdx = 0; return; }
    const target = strictlyGT ? t : (t + (graceSec || 0));
    S.nextPauseIdx = firstMark(arr, target, "gt");
  }
  function setNextPauseIdxFromInclusive(t) {
    const arr = S.pauseMarks;
    if (!arr.length) { S.nextPauseIdx = 0; return; }
    S.nextPauseIdx = firstMark(arr, t, "gte");
  }
  function filterPauseMarksToRegion() {
    if (!ENABLE_PAUSE_MARKS || !S.region) { S.pauseMarks = []; S.nextPauseIdx = 0; return; }
    const st = S.region.start ?? 0;
    const en = S.region.end ?? S.duration;
    const src = stopMarksRequested;
    let i = 0, j = src.length - 1;
    while (i <= j && src[i] < st) i++;
    while (j >= i && src[j] > en) j--;
    S.pauseMarks = i <= j ? src.slice(i, j + 1) : [];
    setNextPauseIdxFrom(S.ws?.getCurrentTime?.() ?? st, true);
  }
  function filterTimeMarksToRegion() {
    if (!timeMarksRequested.length || !S.region) { S.timeMarks = []; return; }
    const st = S.region.start ?? 0;
    const en = S.region.end ?? S.duration;
    let i = 0, j = timeMarksRequested.length - 1;
    while (i <= j && timeMarksRequested[i] < st) i++;
    while (j >= i && timeMarksRequested[j] > en) j--;
    S.timeMarks = i <= j ? timeMarksRequested.slice(i, j + 1) : [];
  }

  /* ---------- Pause scheduler ---------- */
  function scheduleNextPause() {
    if (!ENABLE_PAUSE_MARKS) return;
    clearTimer();
    if (!isActive()) return;

    const ws = S.ws; if (!ws || !ws.isPlaying() || S.parkedAtEnd) return;
    if (!S.pauseMarks.length || S.nextPauseIdx >= S.pauseMarks.length) return;

    const msLeft = S.suppressPausesUntil - nowMs();
    if (msLeft > 0) {
      S.timer = setTimeout(() => { if (isCurrentWave(ws)) scheduleNextPause(); }, msLeft + 10);
      return;
    }

    const now = ws.getCurrentTime();
    const end = regionEnd();
    let target = S.pauseMarks[S.nextPauseIdx];
    if (target > end) return;

    if (target <= now + 1e-6) {
      S.nextPauseIdx++;
      if (S.nextPauseIdx < S.pauseMarks.length) scheduleNextPause();
      return;
    }

    const delayMs = Math.max(((target - now) / (Math.abs(S.rate) || 1)) * 1000, 20);
    S.timer = setTimeout(() => {
      if (!isCurrentWave(ws)) return;
      if (nowMs() < S.suppressPausesUntil || !ws.isPlaying()) { scheduleNextPause(); return; }
      const nudge = isMobile ? NUDGE_BEFORE : 0;
      S.pausedAtMark = true;
      S.lastPausedMark = target;
      pauseThenSnap(Math.max(0, target - nudge));
      S.nextPauseIdx++;
      clearTimer();
    }, delayMs);
  }

  function goToStart(shouldPlayAfter = false) {
    const st = regionStart();
    pauseThenSnap(st);
    S.parkedAtEnd = false;
    resetMarkFlags();
    setNextPauseIdxFrom(st, true);
    if (shouldPlayAfter) {
      const ws = S.ws;
      requestAnimationFrame(() => playSafe(ws));
    }
  }

  function navigationMarks() {
    const marks = S.timeMarks.length ? S.timeMarks : S.pauseMarks;
    if (marks.length) return marks;
    const start = regionStart();
    const end = regionEnd();
    return end > start ? [start, end] : [start];
  }

  function prevTarget(t) {
    if (!S.region) return 0;
    const arr = navigationMarks();
    const st = regionStart();
    if (!arr.length) return st;
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < t - 1e-6) lo = mid + 1; else hi = mid; }
    const idx = lo - 1;
    return (idx >= 0) ? arr[idx] : st;
  }

  function jumpNextMark() {
    const ws = S.ws; if (!ws) return;
    const current = ws.getCurrentTime();
    const arr = navigationMarks();
    const idx = firstMark(arr, current, "gt");
    if (idx < arr.length) skipBy(arr[idx] - current);
  }

  function jumpPrevAndPlay() {
    const ws = S.ws; if (!ws) return;
    const base = S.parkedAtEnd ? regionEnd() : ws.getCurrentTime();
    const target = prevTarget(base);
    if (ws.isPlaying()) {
      setPlayhead(target);
      S.parkedAtEnd = false;
      resetMarkFlags();
      setNextPauseIdxFromInclusive(target);
      clearTimer();
      scheduleNextPause();
    } else {
      pauseThenSnap(target);
      S.parkedAtEnd = false;
      resetMarkFlags();
      setNextPauseIdxFromInclusive(target);
      requestAnimationFrame(() => playSafe(ws));
      scheduleNextPause();
    }
  }

  function skipBy(deltaSec) {
    const ws = S.ws; if (!ws) return;
    const st = regionStart();
    const en = regionEnd();
    const cur = ws.getCurrentTime();

    let t = cur + deltaSec;
    if (t < st) t = st;
    if (t > en) t = Math.max(st, en - 0.001);

    const arr = S.pauseMarks;
    if (arr.length && deltaSec < 0) {
      const i = firstMark(arr, t, "gte");
      if (i < arr.length) {
        const boundary = arr[i];
        if (t >= boundary - CATCH_EPS) t = Math.min(boundary - NUDGE_BEFORE, Math.max(st, t));
        if (t >= boundary) t = Math.max(st, boundary - NUDGE_BEFORE);
      }
    }

    if (ws.isPlaying()) {
      setPlayhead(t);
      S.parkedAtEnd = false;
      resetMarkFlags();
      deltaSec < 0 ? setNextPauseIdxFromInclusive(t)
                   : setNextPauseIdxFrom(t, false, CLICK_GRACE_SEC);
      clearTimer();
      if (ENABLE_PAUSE_MARKS) scheduleNextPause();
    } else {
      pauseThenSnap(t);
      S.parkedAtEnd = false;
      resetMarkFlags();
      deltaSec < 0 ? setNextPauseIdxFromInclusive(t)
                   : setNextPauseIdxFrom(t, false, CLICK_GRACE_SEC);
      clearTimer();
    }
  }

  const jumpBack = () => skipBy(-skipBackwardSeconds);

  /* ---------- Create WaveSurfer (media-first + exact seek) ---------- */

  function createWaveSurfer(url) {
    if (!isCurrentCard()) return;
    let destroyed = false;
    const isWaveActive = () => !destroyed && isCurrentCard();

    // Create owned <audio> element
    const audio = document.createElement("audio");
    audio.preload = "auto";
    if (!useLocalMediaLoader) audio.crossOrigin = "anonymous";
    audio.playsInline = true;
    audio.setAttribute("playsinline", "playsinline");
    audio.setAttribute("webkit-playsinline", "webkit-playsinline");
    audio.autoplay = false;
    const updatePlayControl = () => {
      if (!isWaveActive() || !playPauseBtn || S.audio !== audio) return;
      const playing = String(!audio.paused && !audio.ended && !audio.error);
      playPauseBtn.dataset.playing = playing;
      playPauseBtn.setAttribute("aria-pressed", playing);
    };
    for (const event of ["play", "pause", "ended", "error"]) {
      audio.addEventListener(event, updatePlayControl);
      addWaveCleanup(() => audio.removeEventListener(event, updatePlayControl));
    }
    // Safety: if a stale async tries to play this audio after we’re inactive, stop it instantly.
    const guardPlay = () => { if (!isWaveActive()) { try { audio.pause(); } catch {} } };
    audio.addEventListener("play", guardPlay);
    addWaveCleanup(() => audio.removeEventListener("play", guardPlay));

    S.audio = audio;
    updatePlayControl();

    // cheaper first paint; adapt after 'ready'
    const initialMinPx = 14;

    const ws = WaveSurfer.create({
      container: wfContainer,
      backend: "MediaElement",
      media: audio,
      url: undefined,
      autoplay: false,
      height: isNarrow ? 64 : 60,
      waveColor: "#c5c5c5",
      progressColor: "orangered",
      cursorColor: "transparent",
      pixelRatio: S.pixelRatio,
      normalize: false,
      minPxPerSec: initialMinPx,
      interact: true,
      autoCenter: false,
    });

    ws.on("error", (e) => { if (isWaveActive()) console.error("[player] WaveSurfer error:", e); });

    // Register this instance in the global registry (so the next side can kill us)
    const registryEntry = { token, ws, audio, container: wfContainer, cleanup: null };
    window.__ankiWaveRegistry.add(registryEntry);
    ensureWaveRegistryObserver();

    let waveformLoadPromise = null;
    const ensureWaveformLoaded = () => {
      if (!isWaveActive()) return Promise.resolve();
      if (S.waveformReady) return Promise.resolve();
      if (waveformLoadPromise) return waveformLoadPromise;

      waveformLoadPromise = loadWaveformSource(ws, url, {
        isActive: isWaveActive,
        registerCancel: (cancel) => addWaveCleanup(cancel),
      }).finally(() => {
        if (!S.waveformReady) waveformLoadPromise = null;
      });

      return waveformLoadPromise;
    };
    S._ensureWaveformLoaded = ensureWaveformLoaded;

    const regions = ws.registerPlugin(RegionsPlugin.create({ dragSelection: Boolean(userCfg.dragSelection) }));
    S.ws = ws; S.regions = regions; window.currentWaveSurfer = ws;

    const media = S.audio || ws.getMediaElement?.();
    if (media) {
      const onMediaError = () => {
        const err = media.error;
        if (isWaveActive()) console.error("[player] MediaElement error", err?.code, err);
      };
      const onMetadata = () => {
        if (!isWaveActive()) return;
        try { media.currentTime = Math.max(0, timeStart); } catch {}
      };
      media.addEventListener("error", onMediaError);
      media.addEventListener("loadedmetadata", onMetadata, { once: true });
      addWaveCleanup(() => media.removeEventListener("error", onMediaError));
      addWaveCleanup(() => media.removeEventListener("loadedmetadata", onMetadata));
    }

    // The pinned WaveSurfer emits decode before its first canvas render. Set
    // final density here, rather than recreating every canvas in the ready handler.
    ws.on("decode", (duration) => {
      if (!isWaveActive()) return;
      const pxPerSec = Math.max(6, Math.min(24, 2500 / Math.max(1, duration)));
      try { ws.setOptions?.({ minPxPerSec: pxPerSec }); } catch {}
    });

    ws.once("ready", () => {
      if (!isWaveActive()) return;

      S.waveformReady = true;
      S.duration = ws.getDuration(); S.rate = initialRate;
      ws.setPlaybackRate(initialRate, true);

      const m = S.audio || ws.getMediaElement?.();
      preservePitch(m);

      const start = Math.min(Math.max(0, timeStart), Math.max(0, S.duration - 0.001));
      const end   = safeRegionEnd(S.duration);
      S.region = regions.addRegion({
        id: "region", start, end,
        color: HIDDEN_REGION_COLOR, drag: true, resize: true,
      });

      S.parkedAtEnd = false;
      resetMarkFlags();
      filterPauseMarksToRegion();
      filterTimeMarksToRegion();

      pauseThenSnap(start);
      sizeStickyPlayer();
    });

    regions.on("region-updated", () => {
      if (!isWaveActive()) return;
      S.parkedAtEnd = false;
      resetMarkFlags();
      filterPauseMarksToRegion();
      filterTimeMarksToRegion();
      if (S.ws?.isPlaying()) scheduleNextPause();
    });

    // === Timestamp: 1 digit after dot, no trailing "s" ===
    const updateTimestamp = rafThrottle((t) => {
      if (!timestampEl || !isWaveActive()) return;
      const oneDec = (Math.round(t * 10) / 10).toFixed(1);
      timestampEl.textContent = oneDec;
    });

    ws.on("timeupdate", (t) => {
      if (!isWaveActive()) return;
      updateTimestamp(t);
      if (!S.region) return;
      const en = regionEnd();

      if (ENABLE_PAUSE_MARKS && ws.isPlaying() && nowMs() >= S.suppressPausesUntil) {
        const arr = S.pauseMarks;
        const idx = S.nextPauseIdx;
        if (arr.length && idx < arr.length) {
          const target = arr[idx];
          if (target <= en && target >= t) {
            const EPS = isMobile ? MOBILE_EPS : Math.max(0.02, 0.005 * Math.abs(S.rate || 1));
            if (t + EPS >= target) {
              const nudge = isMobile ? NUDGE_BEFORE : 0;
              S.pausedAtMark = true;
              S.lastPausedMark = target;
              pauseThenSnap(Math.max(0, target - nudge));
              S.nextPauseIdx++;
              S.parkedAtEnd = false;
              return;
            }
          }
        }
      }

      if (ws.isPlaying() && t >= en - 0.004) {
        const safe = Math.max((S.region?.start ?? 0), en - EPS_END);
        ws.pause();
        requestAnimationFrame(() => {
          if (!isWaveActive()) return;
          pauseThenSnap(safe);
          S.parkedAtEnd = true;
          resetMarkFlags();
          setNextPauseIdxFrom(en, true);
          clearTimer();
        });
      }
    });

    ws.on("interaction", () => {
      if (!isWaveActive() || !S.region) return;
      S.userSeeking = true;
      S.wantAutoPlayOnClick = true;
      S.parkedAtEnd = false;
      resetMarkFlags();
      clearTimer();
      S.suppressPausesUntil = nowMs() + suppressPauseDurationMs();
      if (!ws.isPlaying()) playSafe(ws);
    });

    ws.on("seek", (p) => {
      if (!isWaveActive()) return;
      const clickedTime = p * S.duration;
      const st = S.region?.start ?? 0;
      const en = regionEnd();

      if (S.userSeeking) {
        let t = clickedTime;
        if (t < st) t = st;
        if (t > en) t = Math.max(st, en - 0.001);

        setPlayhead(t);
        setNextPauseIdxFrom(t, false, CLICK_GRACE_SEC);

        if (S.wantAutoPlayOnClick) {
          playSafe(ws);
          S.wantAutoPlayOnClick = false;
        }

        clearTimer();
        if (ENABLE_PAUSE_MARKS) scheduleNextPause();

        S.userSeeking = false;
        return;
      }

      S.parkedAtEnd = (Math.abs(clickedTime - en) < 0.003);
      resetMarkFlags();
      setNextPauseIdxFrom(clickedTime, true);
      clearTimer();
      if (ENABLE_PAUSE_MARKS && ws.isPlaying() && !S.parkedAtEnd) scheduleNextPause();
    });

    ws.on("play", () => {
      if (!isWaveActive()) { try { ws.pause(); } catch {} return; }
      if (S.isResetting) { ws.pause(); return; }

      const unstuck = S.pausedAtMark && S.lastPausedMark != null;
      if (unstuck) {
        resumeAfterMark();
        return;
      }

      const st = regionStart();
      const en = regionEnd();
      const t  = ws.getCurrentTime();

      if (S.parkedAtEnd || t < st || t >= en) {
        restartFrom(st);
      } else {
        setNextPauseIdxFrom(t, false, CLICK_GRACE_SEC);
        if (ENABLE_PAUSE_MARKS) scheduleNextPause();
      }
    });

    ws.on("pause", () => { if (isWaveActive()) clearTimer(); });

    // Instance-local killer for safety (used on pagehide)
    function destroyWave() {
      if (destroyed) return;
      const mediaSrc = audio.currentSrc || audio.src || "";
      destroyed = true;
      clearTimer();
      drainCleanups(S.waveCleanups);
      try { ws.unAll(); ws.destroy(); } catch {}
      try { audio.pause(); audio.removeAttribute("src"); } catch {}
      if (mediaSrc.startsWith("blob:")) {
        try { URL.revokeObjectURL(mediaSrc); } catch {}
      }
      window.__ankiWaveRegistry.delete(registryEntry);
      if (!window.__ankiWaveRegistry.size && window.__ankiWaveRegistryObserver) {
        window.__ankiWaveRegistryObserver.disconnect();
        window.__ankiWaveRegistryObserver = null;
      }
      if (window.currentWaveSurfer === ws) window.currentWaveSurfer = null;
      if (S.ws === ws) { S.ws = null; S.region = null; }
      if (S.regions === regions) S.regions = null;
      if (S.audio === audio) S.audio = null;
      if (S._reloadWave === destroyWave) S._reloadWave = null;
      if (S._ensureWaveformLoaded === ensureWaveformLoaded) S._ensureWaveformLoaded = null;
      S.waveformReady = false;
    }

    let killed = false;
    function killSelf() {
      if (killed) return;
      killed = true;
      if (isActive()) window.__ankiWaveGen++;
      destroyWave();
      drainCleanups(S.cleanups);
      S.waveCleanups.length = 0;
      if (S._kill === killSelf) S._kill = null;
    }
    registryEntry.cleanup = killSelf;
    S._reloadWave = destroyWave;

    // Attach lifecycle killers
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        try { ws.pause(); } catch {}
        clearTimer();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    addWaveCleanup(() => document.removeEventListener("visibilitychange", handleVisibilityChange));

    const handlePageHide = () => {
      killSelf();
    };
    addEventListener("pagehide", handlePageHide, { once: true });
    addWaveCleanup(() => removeEventListener("pagehide", handlePageHide));

    // Also return a local cleanup in case your template calls it
    S._kill = killSelf;

    ensureWaveformLoaded().catch((error) => {
      if (isWaveActive() && error?.name !== "AbortError") {
        console.error("[player] Initial waveform load failed:", error);
      }
    });
  }

  /* ---------- Controls (public API) ---------- */

  function playPauseReady(ws) {
    if (!isCurrentWave(ws)) return;
    if (ws.isPlaying()) { ws.pause(); return; }

    const r = S.region;
    if (r) {
      if (resumeAfterMark()) {
        return;
      }

      const t  = ws.getCurrentTime();
      const st = r.start ?? 0;
      const en = r.end ?? S.duration;

      if (S.parkedAtEnd || t < st || t >= en) {
        restartFrom(st);
        return;
      } else {
        setNextPauseIdxFrom(t, false, CLICK_GRACE_SEC);
      }
    }

    S.suppressPausesUntil = nowMs() + suppressPauseDurationMs();
    requestAnimationFrame(() => playSafe(ws));
    scheduleNextPause();
  }

  function playPause() {
    if (!isCurrentCard()) return;
    const ws = S.ws; if (!ws) return;
    if (ws.isPlaying()) { ws.pause(); return; }
    if (!S.waveformReady) {
      S._ensureWaveformLoaded?.()
        .then(() => playPauseReady(ws))
        .catch((error) => {
          if (isCurrentWave(ws)) console.error("[player] Waveform load failed:", error);
        });
      return;
    }
    playPauseReady(ws);
  }

  function stopPlayback() {
    if (!isCurrentCard() || !S.ws) return;
    S.ws.stop();
    S.parkedAtEnd = false;
    resetMarkFlags();
    setNextPauseIdxFrom(S.region ? S.region.start : 0, true);
    clearTimer();
  }

  function resetRegion() {
    if (!isCurrentCard() || !S.ws || !S.regions) return;
    S.isResetting = true;
    if (S.ws.isPlaying()) S.ws.pause();
    clearTimer();
    S.regions.clearRegions();

    S.region = S.regions.addRegion({
      id: "region", start: Math.max(0, timeStart), end: safeRegionEnd(S.duration),
      color: HIDDEN_REGION_COLOR, drag: true, resize: true,
    });

    S.parkedAtEnd = false;
    resetMarkFlags();
    filterPauseMarksToRegion();
    filterTimeMarksToRegion();
    goToStart(false);
    const ws = S.ws;
    setTimeout(() => { if (isCurrentWave(ws)) S.isResetting = false; }, 0);
  }

  function setSpeed(s) {
    if (!isCurrentCard()) return;
    const ws = S.ws; if (!ws) return;
    S.rate = s;
    ws.setPlaybackRate(s, true);
    const m = S.audio || ws.getMediaElement?.();
    preservePitch(m);
    if (ws.isPlaying() && !S.parkedAtEnd) { clearTimer(); scheduleNextPause(); }
  }

  function loadNewAudio(newUrl) {
    if (!isCurrentCard()) return;
    const cleaned = cleanAudioUrl(newUrl);
    if (!cleaned) { console.error("[player] loadNewAudio got empty URL from:", newUrl); return; }
    activeGen = (window.__ankiWaveGen || 0) + 1;
    window.__ankiWaveGen = activeGen;
    S._reloadWave?.();
    S.ws = null;
    S.regions = null;
    S.region = null;
    S.audio = null;
    S.duration = 0;
    S.isResetting = false;
    S.userSeeking = false;
    S.wantAutoPlayOnClick = false;
    S.suppressPausesUntil = 0;
    clearTimer();
    createWaveSurfer(cleaned);
  }

  // Expose for buttons (unchanged API)
  const controls = { playPause, stopPlayback, resetRegion, setSpeed, loadNewAudio };
  Object.assign(window, controls);
  addCleanup(() => {
    for (const [name, control] of Object.entries(controls)) {
      if (window[name] === control) delete window[name];
    }
  });

  /* ---------- Sticky sizing ---------- */

  const rootStyle = document.documentElement.style;
  let measuredPlayerHeight = "";
  const measureStickyPlayer = () => {
    const el = playerContainer;
    if (!el || !isCurrentCard()) return;
    const height = el.getBoundingClientRect().height;
    if (height <= 0) return;
    const value = height + "px";
    if (measuredPlayerHeight === value) return;
    measuredPlayerHeight = value;
    rootStyle.setProperty("--player-height", value);
  };
  const sizeStickyPlayer = rafThrottle(measureStickyPlayer);
  // Measure at mount rather than waiting on audio decoding. A single scoped
  // observer also handles text-size/rotation/layout changes of the player.
  measureStickyPlayer();
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(measureStickyPlayer);
    observer.observe(playerContainer, { box: "border-box" });
    addCleanup(() => observer.disconnect());
  } else {
    addEventListener("resize", sizeStickyPlayer, { passive: true });
    addCleanup(() => removeEventListener("resize", sizeStickyPlayer));
    addEventListener("orientationchange", sizeStickyPlayer, { passive: true });
    addCleanup(() => removeEventListener("orientationchange", sizeStickyPlayer));
  }
  addCleanup(() => {
    if (measuredPlayerHeight && rootStyle.getPropertyValue("--player-height") === measuredPlayerHeight) {
      rootStyle.removeProperty("--player-height");
    }
  });

  /* ---------- Init ---------- */

  function waitForWaveformLayout() {
    watchWaveReadiness((expired, stop) => {
      if (!isActive()) { stop(); return; }
      const activeRoot = findActivePlayerRoot();
      if (activeRoot && activeRoot !== playerRoot) {
        stop();
        initPlayer({ ...userCfg, __ankiWaveDomReady: true });
        return;
      }

      if (!wfContainer.isConnected || activeRoot !== playerRoot) {
        stop();
        // Replacement can arrive in a later task. Restart the bounded
        // missing-root wait rather than keeping observers on the old element.
        initPlayer({ ...userCfg, __ankiWaveDomReady: true });
        return;
      }

      const rect = wfContainer.getBoundingClientRect();
      if (rect.width > 0) {
        stop(false);
        createWaveSurfer(audioUrl);
      } else if (expired) {
        console.warn("[player] Waveform layout did not become measurable within the startup budget");
      }
    }, wfContainer, () => drainCleanups(S.cleanups));
  }

  /* ---------- Keyboard ---------- */

  if (window._waveDetachKeys) { try { window._waveDetachKeys(); } catch {} window._waveDetachKeys = null; }

  let numericPlayPauseKeyDownHandled = false;
  function keyHandler(e) {
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    const ws = S.ws; if (!ws || !isCurrentCard()) return;
    const key = (e.key || "").toLowerCase();
    const code = e.code || "";
    const isNumericPlayPause = key === "7" || playPauseKeyCodes.has(code) ||
      playPauseKeyNumbers.has(e.keyCode) || playPauseKeyNumbers.has(e.which);
    if (key === keyboard.skipBackward) { e.preventDefault(); jumpBack(); }
    else if (key === keyboard.prevMark) { e.preventDefault(); jumpPrevAndPlay(); }
    else if (key === keyboard.skipForward) { e.preventDefault(); jumpNextMark(); }
    else if (playPauseKeys.has(key) || isNumericPlayPause) {
      if (e.type === "keyup") {
        const keydownWasHandled = numericPlayPauseKeyDownHandled;
        numericPlayPauseKeyDownHandled = false;
        if (!isNumericPlayPause || keydownWasHandled) return;
      } else if (isNumericPlayPause) {
        numericPlayPauseKeyDownHandled = true;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      playPause();
    }
    else if (longBackKeys.has(key)) { e.preventDefault(); skipBy(-100); }
  }

  window.addEventListener("keydown", keyHandler, { passive: false, capture: true });
  window.addEventListener("keyup", keyHandler, { passive: false, capture: true });
  const detachKeys = () => {
    window.removeEventListener("keydown", keyHandler, { passive: false, capture: true });
    window.removeEventListener("keyup", keyHandler, { passive: false, capture: true });
  };
  window._waveDetachKeys = detachKeys;
  addCleanup(() => {
    detachKeys();
    if (window._waveDetachKeys === detachKeys) window._waveDetachKeys = null;
  });

  /* ---------- Buttons ---------- */

  const on = (el, ev, fn) => {
    if (!el) return;
    el.addEventListener(ev, fn);
    addCleanup(() => el.removeEventListener(ev, fn));
  };
  on(playPauseBtn,    "click", playPause);
  on(prevMarkBtn,     "click", jumpPrevAndPlay);
  on(stopBtn,         "click", stopPlayback);
  on(skipBackwardBtn, "click", jumpBack);
  on(resetRegionBtn,  "click", resetRegion);

  const boot = () => {
    if (!isActive()) return;
    waitForWaveformLayout();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
}
