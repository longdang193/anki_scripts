const SELECTOR = "[data-gv-adaptive-word]";
const REVERSE_AFTER_DAYS = 60;
const WAIT_MS = 850;

function validReview(days) {
  return Number.isInteger(days) && days >= 0;
}

async function androidDays() {
  const api = new AnkiDroidJS({
    version: "0.0.3",
    developer: "https://github.com/longdang193/anki_scripts",
  });
  const first = await api.ankiGetCardId();
  if (!first.success) return null;
  const [type, interval] = await Promise.all([api.ankiGetCardType(), api.ankiGetCardInterval()]);
  const last = await api.ankiGetCardId();
  if (!last.success || first.value !== last.value || !type.success || type.value !== 2 ||
      !interval.success || !validReview(interval.value)) return null;
  return interval.value;
}

async function desktopDays(root, deadline) {
  // The Desktop API and the Custom Scheduling bridge can both arrive late.
  // Never poll beyond this question's existing render budget.
  while (root.isConnected) {
    const remaining = deadline - performance.now();
    if (remaining <= 0) break;
    const bridge = globalThis.gvAdaptiveWordDesktop;
    if (typeof globalThis.anki?.mutateNextCardStates === "function" &&
        typeof bridge?.read === "function") {
      const days = await bridge.read(root);
      if (validReview(days)) return days;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(20, remaining)));
  }
  return null;
}

export async function showAdaptiveWord(root = document.querySelector(SELECTOR)) {
  if (!root?.isConnected) return;
  const deadline = performance.now() + WAIT_MS;
  let timeout;
  let days;
  try {
    days = await Promise.race([
      typeof AnkiDroidJS === "function" ? androidDays() : desktopDays(root, deadline),
      new Promise((resolve) => { timeout = setTimeout(() => resolve(null), WAIT_MS); }),
    ]);
  } catch {
    days = null;
  } finally {
    clearTimeout(timeout);
  }
  if (!root.isConnected || root.dataset.direction) return;

  const gloss = root.querySelector("[data-reverse]");
  const reverse = validReview(days) && days >= REVERSE_AFTER_DAYS && Boolean(gloss.textContent.trim());
  root.querySelector("[data-forward]").hidden = reverse;
  gloss.hidden = !reverse;
  root.dataset.direction = reverse ? "reverse" : "forward";
  root.hidden = false;
}
