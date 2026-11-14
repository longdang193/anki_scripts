const pronunciationAutoplayRegistry = new Map();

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

  const play = () => {
    const root = document.querySelector(selector);
    const target = root?.querySelector(".soundLink, .replaybutton");
    target?.click();
  };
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

