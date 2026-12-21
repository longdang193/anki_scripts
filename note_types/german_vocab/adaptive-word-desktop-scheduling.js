// Paste into Anki Desktop's built-in Deck Options > Custom Scheduling.
// This reads states.current only. It never writes states or customData.
(() => {
  const reviewer = globalThis.anki;
  if (globalThis.gvAdaptiveWordDesktop ||
      typeof reviewer?.mutateNextCardStates !== "function" ||
      typeof globalThis._showQuestion !== "function") return;

  const readDays = (state) => {
    const normal = state?.normal ?? state?.filtered?.rescheduling?.originalState;
    const days = normal?.review?.scheduledDays;
    return Number.isInteger(days) && days >= 0 ? days : null;
  };
  let sequence = 0;
  let queued = null;
  let shown = null;
  const initial = { promise: Promise.resolve(readDays(states.current)), seen: false };

  globalThis.gvAdaptiveWordDesktop = {
    read(root) {
      const key = root.previousElementSibling?.dataset.gvAdaptiveTicket;
      if (shown && key === String(shown.sequence)) return shown.promise;
      // The native hook is already running on the first question when we install.
      if (sequence === 0 && !initial.seen) {
        initial.seen = true;
        return initial.promise;
      }
      return null;
    },
  };

  const mutate = reviewer.mutateNextCardStates;
  reviewer.mutateNextCardStates = function (key, change) {
    let finish;
    const promise = new Promise((resolve) => { finish = resolve; });
    queued = { sequence: ++sequence, promise };
    return mutate.call(this, key, async (current, ...rest) => {
      finish(readDays(current.current));
      return change(current, ...rest);
    });
  };

  const nativeShow = globalThis._showQuestion;
  globalThis._showQuestion = function (html, ...rest) {
    // Stamp the exact question call synchronously, before rendering or fetching
    // completes, so a late callback cannot supply the following card's stats.
    shown = queued;
    queued = null;
    if (shown && html.includes("data-gv-adaptive-word")) {
      html = html.replace(/(<section\b[^>]*\bdata-gv-adaptive-word\b)/,
        '<span hidden data-gv-adaptive-ticket="' + shown.sequence + '"></span>$1');
    }
    return nativeShow.call(this, html, ...rest);
  };
})();
