const MAX_TRACKS = 16;
const MAX_INDEX_BYTES = 8 * 1024 * 1024;
const INDEX_TIMEOUT_MS = 3000;
const INDEX_RETRY_MS = 10000;
const INDEX_FILE = "./_gv_adaptive_word_audio.json";
const audioExtension = /\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)$/i;
let indexPromise;
let retryIndexAt = 0;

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
  const word = content(root.querySelector("[data-forward] .gv-word-header"));
  if (!word) return null;
  const context = content(root.querySelector("[data-forward] #contextShuffled"));
  const meaning = content(root.querySelector("template[data-reverse]")?.content.querySelector("#meaning"));
  const identity = JSON.stringify([
    word, context, meaning, Boolean(button.dataset.sentenceAudio), Boolean(button.dataset.wordAudio),
  ]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fetchLocalAudioIndex() {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), INDEX_TIMEOUT_MS);
  try {
    const response = await fetch(INDEX_FILE, { cache: "no-cache", signal: controller.signal });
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

function localAudioIndex() {
  if (!indexPromise && performance.now() < retryIndexAt) return null;
  indexPromise ??= fetchLocalAudioIndex().then(index => {
    if (!index) {
      // A synced asset can arrive after the reviewer opens. Cache successes,
      // but avoid retrying a missing or invalid file on every subsequent card.
      retryIndexAt = performance.now() + INDEX_RETRY_MS;
      indexPromise = null;
    }
    return index;
  });
  return indexPromise;
}

export async function initAdaptiveWordAudio(root, { autoplay = true } = {}) {
  const button = root.querySelector("[data-gv-play-forward-audio]");
  const isForward = () => root.isConnected && root.dataset.direction === "forward";
  if (
    !isForward() || !button || button.dataset.audioReady ||
    (!button.dataset.sentenceAudio && !button.dataset.wordAudio) ||
    // Native replay owns the fallback even when only sentence audio exists.
    root.querySelector("[data-forward] :is(.gv-primary-audio, .gv-pronunciation)")
  ) return;
  const key = await lookupKey(root, button);
  if (!key || !isForward()) return;
  const groups = adaptiveAudioTracks(await localAudioIndex(), key);
  const tracks = groups.flat();
  // A media file may arrive after the next question. Never play stale audio.
  if (!isForward() || !tracks.length || button.dataset.audioReady) return;
  button.dataset.audioReady = "true";
  const controls = ["sentence", "word"].flatMap((name, index) => {
    const control = button.querySelector(`[data-gv-audio-group="${name}"]`);
    if (!control || !groups[index].length) return [];
    control.hidden = false;
    return [[control, () => playTracks(groups[index])]];
  });
  button.hidden = false;

  let current = null;
  let generation = 0;
  let lastReplay = -Infinity;

  function stop() {
    generation++;
    if (current) {
      current.onended = null;
      current.onerror = null;
      current.pause();
      current.removeAttribute("src");
      current.load();
    }
    current = null;
  }

  function playTracks(clips) {
    if (!isForward()) return;
    stop();
    const token = generation;
    const audio = new Audio();
    current = audio;
    let index = 0;
    const playCurrent = () => {
      if (token !== generation || !isForward() || index >= clips.length) return;
      // Only local basenames are allowed, even if a note contains stale data.
      audio.src = "./" + encodeURIComponent(clips[index]);
      audio.play()?.catch(() => {
        // A gesture-required client can still use the button or shortcut.
      });
    };
    const advance = () => {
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
  }

  document.addEventListener("keydown", onKey, { passive: false });
  controls.forEach(([control, handler]) => control.addEventListener("click", handler));
  observer.observe(document.documentElement, { childList: true, subtree: true });
  observer.observe(root, { attributes: true, attributeFilter: ["data-direction"] });
  if (autoplay) playTracks(tracks);
}
