// Paste into Anki Desktop's built-in Deck Options > Custom Scheduling.
// This reads states.current only. It never writes states or customData.
(() => {
  if (globalThis.gvAdaptiveWordDesktop) return;
  if (globalThis.gvAdaptiveWordDesktopPending) {
    // More than one question may now be in flight. Wait for a stamped one.
    globalThis.gvAdaptiveWordDesktopPending.initial = null;
    return;
  }

  const readDays = (state) => {
    const normal = state?.normal ?? state?.filtered?.rescheduling?.originalState;
    if (normal?.new || normal?.learning || normal?.relearning) return 0;
    const days = normal?.review?.scheduledDays;
    return Number.isInteger(days) && days >= 0 ? days : null;
  };

  function install(initial) {
    const reviewer = globalThis.anki;
    const nativeShow = globalThis._showQuestion;
    if (typeof reviewer?.mutateNextCardStates !== "function" ||
        typeof nativeShow !== "function") return false;

    let sequence = 0;
    let queued = null;
    let shown = null;
    globalThis.gvAdaptiveWordDesktop = {
      // A matched question returns its promise, even without an interval.
      // A bare null leaves the template free to wait for a late match.
      read(root) {
        const key = root.previousElementSibling?.dataset.gvAdaptiveTicket;
        if (shown && key === String(shown.sequence)) return shown.promise;
        // The native hook is already running on the first question when we install.
        if (sequence === 0 && initial && (!initial.root || initial.root === root)) {
          const days = initial.days;
          initial = null;
          return Promise.resolve(days);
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
    return true;
  }

  const days = readDays(states.current);
  if (install({ days })) return;

  // If the reviewer initializes late, bootstrap only the same mounted question.
  const root = document.querySelector("[data-gv-adaptive-word]");
  const pending = { initial: root ? { root, days } : null };
  globalThis.gvAdaptiveWordDesktopPending = pending;
  const deadline = performance.now() + 850;
  function retry() {
    const remaining = deadline - performance.now();
    if (remaining <= 0 || install(pending.initial)) {
      delete globalThis.gvAdaptiveWordDesktopPending;
      return;
    }
    setTimeout(retry, Math.min(20, remaining));
  }
  retry();
})();