const MAX_TRACKS = 16;
const MAX_INDEX_BYTES = 8 * 1024 * 1024;
const INDEX_TIMEOUT_MS = 3000;
const INDEX_RETRY_MS = 10000;
const INDEX_MISS_RETRY_MS = 2000;
const INDEX_TTL_MS = 30000;
// The Desktop watcher checks every 30 seconds. Retry quickly at first, then
// back off while allowing enough time for a complete watcher cycle.
const RECOVERY_DELAYS_MS = [2000, 8000, 10000, 10000, 10000, 10000];
const INDEX_FILE = "./_gv_adaptive_word_audio.json";
const audioExtension = /\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)$/i;
let indexPromise;
let retryIndexAt = 0;
let indexReadAt = -Infinity;
let indexPending = false;
const recoveringRoots = new WeakMap();

function mediaFilename(value) {
  return typeof value === "string" && value.length <= 255 && audioExtension.test(value) &&
    !/[\x00-\x1f\x7f/\\:<>]/.test(value);
}

export function adaptiveAudioTracks(index, key) {
  if (index?.version !== 1 || !index.entries || !Object.hasOwn(index.entries, key)) return [];
  const groups = index.entries[key];
  if (!Array.isArray(groups) || groups.length !== 2 ||
      !groups.every(tracks => Array.isArray(tracks) && tracks.length <= MAX_TRACKS && tracks.every(mediaFilename))) {
    return [];
  }
  return groups;
}

function content(node) {
  if (!node) return "";
  const copy = node.cloneNode(true);
  copy.querySelectorAll("script, style, template").forEach(element => element.remove());
  // The offline index hashes raw note fields, not display-only decorations.
  copy.querySelectorAll(".pronunciation-tooltip[data-pronunciation-source]").forEach(tooltip => {
    tooltip.replaceWith(tooltip.dataset.pronunciationSource);
  });
  return copy.textContent.normalize("NFC").replace(/[\s\u0085]+/g, " ").trim();
}

async function lookupKey(root, button) {
  if (!globalThis.crypto?.subtle) return null;
  // The inert reverse fragment already contains the undecorated word from
  // the existing field. Prefer it over the editable, rendered word header.
  const source = root.querySelector("template[data-reverse]")?.content;
  const word = content(source?.querySelector('#gv-data-cache [data-key="word"]') ??
    root.querySelector("[data-forward] .gv-word-header"));
  if (!word) return null;
  const context = content(root.querySelector("[data-forward] #contextShuffled"));
  const meaning = content(source?.querySelector("#meaning"));
  const identity = JSON.stringify([
    word, context, meaning, Boolean(button.dataset.sentenceAudio), Boolean(button.dataset.wordAudio),
  ]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fetchLocalAudioIndex(missingKey) {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), INDEX_TIMEOUT_MS);
  try {
    // Anki Desktop gives media files a long HTTP cache lifetime. On a miss,
    // bypass any browser-cache entry entirely, not just the module snapshot.
    const response = await fetch(INDEX_FILE, { cache: missingKey ? "no-store" : "no-cache", signal: controller.signal });
    if (!response.ok || Number(response.headers.get("content-length")) > MAX_INDEX_BYTES || !response.body) {
      controller.abort();
      return null;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_INDEX_BYTES) {
        controller.abort();
        return null;
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const index = JSON.parse(chunks.join(""));
    return index?.version === 1 && index.entries && typeof index.entries === "object" &&
      !Array.isArray(index.entries) ? index : null;
  } catch {
    return null;
  } finally {
    clearTimeout(deadline);
  }
}

function localAudioIndex(missingKey = false) {
  const now = performance.now();
  // Share an in-flight read. Refresh successful snapshots too: notes can be
  // imported, edited, or synced without closing the reviewer.
  if (indexPending || (indexPromise &&
      now - indexReadAt < (missingKey ? INDEX_MISS_RETRY_MS : INDEX_TTL_MS))) return indexPromise;
  if (now < retryIndexAt) return null;
  indexPending = true;
  indexPromise = fetchLocalAudioIndex(missingKey).then(index => {
    indexPending = false;
    indexReadAt = performance.now();
    if (!index) {
      retryIndexAt = indexReadAt + INDEX_RETRY_MS;
      indexPromise = null;
    }
    return index;
  });
  return indexPromise;
}

function recoverMissingAudio(root, isForward, attempt, callback) {
  // A bounded active-question retry lets a newly synced asset populate the
  // reserved audio row. Cancel immediately on navigation/direction changes.
  if (recoveringRoots.has(root)) return true;
  if (attempt >= RECOVERY_DELAYS_MS.length || !isForward() ||
      typeof MutationObserver !== "function") return false;
  let timer;
  const observer = new MutationObserver(() => {
    if (!isForward()) cleanup();
  });
  function cleanup() {
    clearTimeout(timer);
    observer.disconnect();
    recoveringRoots.delete(root);
  }
  timer = setTimeout(() => {
    cleanup();
    if (isForward()) callback(attempt + 1);
  }, RECOVERY_DELAYS_MS[attempt]);
  recoveringRoots.set(root, cleanup);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  observer.observe(root, { attributes: true, attributeFilter: ["data-direction"] });
  return true;
}

export async function initAdaptiveWordAudio(root, { autoplay = true } = {}, recoveryAttempt = 0) {
  const button = root.querySelector("[data-gv-play-forward-audio]");
  const isForward = () => root.isConnected && root.dataset.direction === "forward";
  if (
    !isForward() || !button || button.dataset.audioReady ||
    (!button.dataset.sentenceAudio && !button.dataset.wordAudio) ||
    // Native replay owns the fallback even when only sentence audio exists.
    root.querySelector("[data-forward] :is(.gv-primary-audio, .gv-pronunciation)")
  ) return;
  const status = button.querySelector?.("[data-gv-audio-status]");
  const key = await lookupKey(root, button);
  if (!isForward()) return;
  if (!key) {
    if (status) {
      status.textContent = "Audio lookup unavailable on this device";
      status.hidden = false;
    }
    return;
  }
  let groups = adaptiveAudioTracks(await localAudioIndex(recoveryAttempt > 0), key);
  // A cached successful index may simply predate this note. A miss can
  // refresh sooner than the ordinary TTL (but never on every question).
  if (!groups.length && isForward()) {
    groups = adaptiveAudioTracks(await localAudioIndex(true), key);
  }
  // Keep the v1 on-disk index [sentence, word]; only playback order changes.
  const tracks = groups.length ? [...groups[1], ...groups[0]] : [];
  if (!isForward() || button.dataset.audioReady) return;
  if (!tracks.length) {
    const recovering = recoverMissingAudio(root, isForward, recoveryAttempt, next => {
      // Do not start surprising late autoplay after an extended blank row.
      // Newly recovered controls are immediately usable via click or key 9.
      initAdaptiveWordAudio(root, { autoplay: false }, next).catch(() => {});
    });
    if (status) {
      status.textContent = recovering ? "Updating audio index…" : "Audio unavailable · refresh index on Desktop";
      status.hidden = false;
    }
    return;
  }
  recoveringRoots.get(root)?.();
  button.dataset.audioReady = "true";
  if (status) status.hidden = true;
  const controls = [["word", 1], ["sentence", 0]].flatMap(([name, index]) => {
    const control = button.querySelector(`[data-gv-audio-group="${name}"]`);
    if (!control || !groups[index].length) return [];
    control.hidden = false;
    return [[control, () => playTracks(groups[index])]];
  });
  button.hidden = false;

  // Keep one lazy player for this question. Release the media resource when
  // a playlist ends, but retain the element for the next explicit replay.
  let player = null;
  let playing = false;
  let generation = 0;
  let lastReplay = -Infinity;

  function stop() {
    generation++;
    if (!player || !playing) return;
    playing = false;
    player.onended = null;
    player.onerror = null;
    player.pause();
    player.removeAttribute("src");
    player.load();
  }

  function playTracks(clips) {
    if (!isForward()) return;
    stop();
    const token = generation;
    const audio = player ??= new Audio();
    playing = true;
    let index = 0;
    const active = () => generation === token && isForward();
    const playCurrent = () => {
      if (!active()) return;
      if (index >= clips.length) {
        stop();
        return;
      }
      // Only local basenames are allowed, even if a note contains stale data.
      audio.src = "./" + encodeURIComponent(clips[index]);
      const clipIndex = index;
      audio.play()?.catch(error => {
        // If a gesture is required, release the media; the button or shortcut
        // can start a fresh playlist. Ignore a superseded play promise.
        // Media failures still advance via onerror as before.
        if (error?.name === "NotAllowedError" && active() && index === clipIndex) stop();
      });
    };
    const advance = () => {
      if (!active()) return;
      index++;
      playCurrent();
    };
    audio.onended = advance;
    audio.onerror = advance;
    playCurrent();
  }

  function onKey(event) {
    if (
      !isForward() || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
      event.key !== "9" || event.target?.closest?.("input, textarea, select, [contenteditable=true]")
    ) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastReplay < 150) return;
    lastReplay = now;
    playTracks(tracks);
  }

  const observer = new MutationObserver(() => {
    if (!isForward()) cleanup();
  });
  function cleanup() {
    observer.disconnect();
    controls.forEach(([control, handler]) => control.removeEventListener("click", handler));
    document.removeEventListener("keydown", onKey);
    stop();
    player = null;
  }

  document.addEventListener("keydown", onKey, { passive: false });
  controls.forEach(([control, handler]) => control.addEventListener("click", handler));
  observer.observe(document.documentElement, { childList: true, subtree: true });
  observer.observe(root, { attributes: true, attributeFilter: ["data-direction"] });
  if (autoplay) playTracks(tracks);
}
