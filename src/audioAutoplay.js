const clickPronunciation = (selector) => {
  const root = document.querySelector(selector);
  const target = root?.querySelector(".soundLink, .replaybutton");
  target?.click();
};

const replayKeyboardRegistry = new Map();

export function initAudioReplay({ selector = "#audiomoney", key = "5" } = {}) {
  const keyLower = String(key).toLowerCase();
  replayKeyboardRegistry.get(keyLower)?.();

  let lastTriggerTime = 0;
  const keyHandler = (event) => {
    const target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    if ((event.key || "").toLowerCase() !== keyLower) return;

    event.preventDefault();
    const now = Date.now();
    if (now - lastTriggerTime < 150) return;
    lastTriggerTime = now;
    clickPronunciation(selector);
  };

  document.addEventListener("keydown", keyHandler, { passive: false });
  const cleanup = () => {
    document.removeEventListener("keydown", keyHandler);
    if (replayKeyboardRegistry.get(keyLower) === cleanup) replayKeyboardRegistry.delete(keyLower);
  };
  replayKeyboardRegistry.set(keyLower, cleanup);
  return cleanup;
}

const schedulePlay = (fn) => {
  if (document.readyState === "complete") {
    requestAnimationFrame(fn);
  } else {
    document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(fn), { once: true });
  }
};

export function initPronunciationAutoplay({ selector = "#audiomoney" } = {}) {
  const play = () => clickPronunciation(selector);

  if (globalThis.onShownHook?.push) {
    globalThis.onShownHook.push(play);
  } else {
    schedulePlay(play);
  }
}
