const clickPronunciation = (selector) => {
  const root = document.querySelector(selector);
  if (!root) return;
  const target = root.querySelector(".soundLink, .replaybutton");
  if (target) {
    target.click();
  }
};

const schedulePlay = (fn) => {
  if (document.readyState === "complete") {
    requestAnimationFrame(fn);
  } else {
    document.addEventListener(
      "DOMContentLoaded",
      () => requestAnimationFrame(fn),
      { once: true }
    );
  }
};

export function initPronunciationAutoplay({ selector = "#audiomoney" } = {}) {
  const play = () => clickPronunciation(selector);

  const hook = globalThis.onShownHook;
  if (hook && typeof hook.push === "function") {
    hook.push(play);
  }

  schedulePlay(play);
}

