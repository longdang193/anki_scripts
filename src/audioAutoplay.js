const clickPronunciation = (selector) => {
  const root = document.querySelector(selector);
  const target = root?.querySelector(".soundLink, .replaybutton");
  target?.click();
};

const replayKeyboardRegistry = new Map();
const pronunciationAutoplayRegistry = new Map();

export function initAudioReplay({ selector = "#audiomoney", key = "9" } = {}) {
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
  let frameId = 0;
  let cancelled = false;

  const run = () => {
    if (cancelled) return;
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      if (!cancelled) fn();
    });
  };

  const onReady = () => {
    document.removeEventListener("DOMContentLoaded", onReady);
    run();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onReady, { once: true });
  } else {
    run();
  }

  return () => {
    cancelled = true;
    document.removeEventListener("DOMContentLoaded", onReady);
    if (frameId) cancelAnimationFrame(frameId);
  };
};

export function initPronunciationAutoplay({ selector = "#audiomoney" } = {}) {
  pronunciationAutoplayRegistry.get(selector)?.();

  const play = () => clickPronunciation(selector);
  const hookList = globalThis.onShownHook?.push ? globalThis.onShownHook : null;
  const cancelScheduledPlay = schedulePlay(play);

  if (hookList) {
    hookList.push(play);
  }

  const cleanup = () => {
    cancelScheduledPlay();
    const index = hookList?.indexOf?.(play) ?? -1;
    if (index >= 0) hookList.splice(index, 1);
    if (pronunciationAutoplayRegistry.get(selector) === cleanup) {
      pronunciationAutoplayRegistry.delete(selector);
    }
  };

  pronunciationAutoplayRegistry.set(selector, cleanup);
  return cleanup;
}

