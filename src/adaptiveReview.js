// Shared, read-only review context for adaptive front layouts. No card type,
// rendering, vocabulary ranking, scheduling mutation or storage dependency.
const DESKTOP_WAIT_MS = 850;
const ANDROID_WAIT_MS = 3000;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let desktopBridgeAbsent = false;
const hasDesktopBridge = () => typeof globalThis.anki?.mutateNextCardStates === "function" &&
  typeof globalThis.gvAdaptiveWordDesktop?.read === "function";
const desktopContext = days => ({ source: "desktop", reviewType: null, days, reps: null });

export const validReviewDays = days => Number.isInteger(days) && days >= 0;

// Stages are ordered [minimumDays, layoutName] boundaries; missing/invalid
// intervals use the caller's conservative fallback rather than a guessed day.
export function resolveReviewStage(days, fallback, boundaries) {
  if (!validReviewDays(days)) return fallback;
  let stage = fallback;
  for (const [minimumDays, layout] of boundaries) {
    if (!validReviewDays(minimumDays) || days < minimumDays) break;
    stage = layout;
  }
  return stage;
}

async function readAndroidReviewInfo(root, deadline, repetitionsFor, onIntervalCandidate) {
  const active = () => root.isConnected && performance.now() < deadline;
  const api = new AnkiDroidJS({
    version: "0.0.3", developer: "https://github.com/longdang193/anki_scripts"
  });
  const first = await api.ankiGetCardId();
  if (!active()) return null;
  if (!first.success) return { retry: true };
  const [type, interval] = await Promise.all([api.ankiGetCardType(), api.ankiGetCardInterval()]);
  if (!active()) return null;
  const introductory = type.success && [0, 1, 3].includes(type.value);
  const days = introductory ? 0 : type.success && type.value === 2 && interval.success && validReviewDays(interval.value) ? interval.value : null;
  onIntervalCandidate(days);
  let reps = null;
  if (repetitionsFor(days)) {
    // Optional native repetitions must not hold up unrelated layouts.
    if (typeof api.ankiGetCardReps === "function") {
      let repsTimer;
      try {
        reps = await Promise.race([
          Promise.resolve().then(() => api.ankiGetCardReps()).catch(() => null),
          new Promise(resolve => { repsTimer = setTimeout(() => resolve(null), Math.min(650, Math.max(0, deadline - performance.now()))); }),
        ]);
      } finally { clearTimeout(repsTimer); }
    }
  }
  if (!active()) return null;
  const last = await api.ankiGetCardId();
  if (!active()) return null;
  if (!last.success) return { retry: true };
  if (first.value !== last.value) return null; // Never retry across card identities.
  if (!type.success && !interval.success && !reps?.success) return { retry: true };
  return {
    source: "android",
    cardId: String(first.value),
    reviewType: type.success ? type.value : null,
    days,
    reps: reps?.success && validReviewDays(reps.value) && Number.isSafeInteger(reps.value) ? reps.value : null,
  };
}

async function androidReviewInfo(root, deadline, repetitionsFor, onIntervalCandidate) {
  // The real Android reviewer can mount its first question before injecting
  // the JS API, especially after an app restart. Wait only within the existing
  // interval budget, leaving the prepared prompt safely masked meanwhile.
  let pollDelay = 20;
  while (root.isConnected && performance.now() < deadline) {
    if (typeof AnkiDroidJS === "function") {
      try {
        const info = await readAndroidReviewInfo(root, deadline, repetitionsFor, onIntervalCandidate);
        if (!info?.retry) return info;
      } catch { /* transient API startup failure; retry within budget */ }
    } else if (hasDesktopBridge()) {
      // A Desktop bridge can bootstrap after a mobile-shaped viewport/user
      // agent already mounted the question. A real native API takes priority.
      return desktopContext(await desktopDays(root, deadline));
    }
    await delay(Math.min(pollDelay, Math.max(0, deadline - performance.now())));
    pollDelay = Math.min(80, pollDelay * 2);
  }
  return null;
}

async function desktopDays(root, deadline) {
  // Use the existing question-ticket bridge, including its late-init contract.
  let pollDelay = 20;
  while (root.isConnected && performance.now() < deadline) {
    const bridge = globalThis.gvAdaptiveWordDesktop;
    if (hasDesktopBridge()) {
      const reading = bridge.read(root);
      if (validReviewDays(reading)) return reading;
      if (typeof reading?.then === "function") {
        const days = await reading;
        return validReviewDays(days) ? days : null;
      }
    }
    await delay(Math.min(pollDelay, Math.max(0, deadline - performance.now())));
    pollDelay = Math.min(80, pollDelay * 2);
  }
  return null;
}

// Read only the current question. Repetition data is opt-in and never required
// for a layout that depends only on interval. Callers may prepare work based
// on a candidate interval but must render using the final same-card result.
export async function readReviewContext(root, {
  timeoutMs, repetitionsFor = () => false, onIntervalCandidate = () => {},
} = {}) {
  if (!root?.isConnected) return null;
  const android = typeof AnkiDroidJS === "function" || (!hasDesktopBridge() && /Android/i.test(globalThis.navigator?.userAgent || ""));
  // A full unsuccessful bootstrap on the same reviewer is enough evidence
  // to stop repeating the timeout. Recheck both globals on every question.
  const bridgeMayArrive = () => globalThis.gvAdaptiveWordDesktop || globalThis.gvAdaptiveWordDesktopPending;
  if (!android && desktopBridgeAbsent && !bridgeMayArrive()) return null;
  let timer;
  const wait = timeoutMs ?? (android ? ANDROID_WAIT_MS : DESKTOP_WAIT_MS);
  if (!Number.isFinite(wait) || wait <= 0) return null;
  const deadline = performance.now() + wait;
  try {
    const info = await Promise.race([
      android ? androidReviewInfo(root, deadline, repetitionsFor, onIntervalCandidate) : desktopDays(root, deadline).then(desktopContext),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), wait); })
    ]);
    // A caller with only a short leftover budget cannot establish that the
    // bridge is absent for the whole reviewer. Keep the full bootstrap cache
    // for other layouts that need the standard Desktop interval lookup.
    if (!android && root.isConnected && (info?.days != null || bridgeMayArrive() || wait >= DESKTOP_WAIT_MS)) {
      desktopBridgeAbsent = info?.days == null && !bridgeMayArrive();
    }
    return root.isConnected ? info : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
