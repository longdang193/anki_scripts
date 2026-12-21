const MAX_TRACKS = 16;
const MAX_PAYLOAD_LENGTH = 16_384;
const audioExtension = /\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)$/i;

function mediaFilename(value) {
  return typeof value === "string" && value.length <= 255 && audioExtension.test(value) &&
    !/[\x00-\x1f\x7f/\\:<>]/.test(value);
}

export function decodeAdaptiveWordAudio(encoded) {
  if (
    typeof encoded !== "string" || !encoded || encoded.length > MAX_PAYLOAD_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
  ) return [];
  try {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const tracks = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return Array.isArray(tracks) && tracks.length <= MAX_TRACKS && tracks.every(mediaFilename) ? tracks : [];
  } catch {
    return [];
  }
}

export function initAdaptiveWordAudio(root, { autoplay = true } = {}) {
  const button = root.querySelector("[data-gv-play-forward-audio]");
  const payload = root.querySelector("[data-gv-forward-audio]");
  const tracks = decodeAdaptiveWordAudio(payload?.content.textContent.trim());
  const isForward = () => root.isConnected && root.dataset.direction === "forward";
  if (
    !isForward() || !button || !tracks.length || button.dataset.audioReady ||
    root.querySelector("[data-forward] .gv-pronunciation") // Legacy front already plays native tags.
  ) return;
  button.dataset.audioReady = "true";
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

  function play() {
    if (!isForward()) return;
    stop();
    const token = generation;
    const audio = new Audio();
    current = audio;
    let index = 0;
    const playCurrent = () => {
      if (token !== generation || !isForward() || index >= tracks.length) return;
      // Only local basenames are allowed, even if a note contains stale data.
      audio.src = "./" + encodeURIComponent(tracks[index]);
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
    play();
  }

  const observer = new MutationObserver(() => {
    if (!isForward()) cleanup();
  });
  function cleanup() {
    observer.disconnect();
    button.removeEventListener("click", play);
    document.removeEventListener("keydown", onKey);
    stop();
  }

  document.addEventListener("keydown", onKey, { passive: false });
  button.addEventListener("click", play);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  observer.observe(root, { attributes: true, attributeFilter: ["data-direction"] });
  if (autoplay) play();
}
