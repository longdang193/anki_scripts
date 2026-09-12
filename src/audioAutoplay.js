const clickPronunciation = (selector) => {
  const root = document.querySelector(selector);
  const target = root?.querySelector(".soundLink, .replaybutton");
  target?.click();
};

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
