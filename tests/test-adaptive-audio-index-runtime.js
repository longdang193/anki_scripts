import assert from "node:assert/strict";

const input = { cloneNode: () => ({ textContent: "Test", querySelectorAll: () => [] }) };
function card(dataset, native = false) {
  return {
    isConnected: true, dataset: { direction: "forward" },
    querySelector(selector) {
      if (selector === "[data-gv-play-forward-audio]") return { dataset };
      if (selector.includes(".gv-primary-audio")) return native ? {} : null;
      if (selector.includes(".gv-word-header")) return input;
      return null;
    },
  };
}

const originalNow = performance.now.bind(performance);
let clock = originalNow();
Object.defineProperty(performance, "now", { value: () => clock, configurable: true });

const { initAdaptiveWordAudio: init } = await import("../src/adaptiveWordAudio.js");
let requests = 0;
const cacheModes = [];
globalThis.fetch = async (_url, { cache }) => {
  cacheModes.push(cache);
  return ++requests === 1
    ? new Response("", { status: 404 })
    : new Response(JSON.stringify({ version: 1, entries: {} }));
};
await init(card({}));
await init(card({ sentenceAudio: "1" }, true));
assert.equal(requests, 0, "silent and native cards must skip the index");
const indexed = () => card({ wordAudio: "1" });
await init(indexed());
await init(indexed());
assert.equal(requests, 1, "failed index should not be fetched on every card");
clock += 11000;
await Promise.all([init(indexed()), init(indexed())]);
await init(indexed());
assert.equal(requests, 2, "one shared retry, then successful index reuse");
// The second read was a valid but stale index missing the note. Cache misses
// must be allowed to refresh it even though the last HTTP request succeeded.
clock += 1999;
await Promise.all([init(indexed()), init(indexed())]);
assert.equal(requests, 2, "recent cache misses share the same snapshot");
clock += 1;
await Promise.all([init(indexed()), init(indexed())]);
assert.equal(requests, 3, "a stale successful index can be refreshed after two seconds");
assert.deepEqual(cacheModes, ["no-cache", "no-cache", "no-store"],
  "only the missing-key refresh bypasses the browser cache");
await init(indexed());
assert.equal(requests, 3, "cache misses cannot read the index on every question");


let reads = 0;
let aborted = false;
globalThis.fetch = async (_url, { signal }) => {
  signal.addEventListener("abort", () => { aborted = true; });
  return { ok: true, headers: new Headers(), body: { getReader: () => ({
    read: async () => {
      reads++;
      return { value: new Uint8Array(5 * 1024 * 1024), done: false };
    },
  }) } };
};
const { initAdaptiveWordAudio: oversized } = await import("../src/adaptiveWordAudio.js?oversized");
await oversized(indexed());
assert.equal(reads, 2, "headerless bodies must stop at the byte limit");
assert.equal(aborted, true);
console.log("Adaptive audio skips unnecessary reads and recovers after a missing index");
const savedSetTimeout = globalThis.setTimeout;
const savedClearTimeout = globalThis.clearTimeout;
const savedFetch = globalThis.fetch;
try {
  for (const phase of ["fetch", "body"]) {
    let runDeadline;
    let scheduledDelay;
    let deadlineCleared = false;
    const timeoutHandle = {};
    let wakeStall;
    const enteredStall = new Promise(resolve => { wakeStall = resolve; });
    let signal;
    let aborts = 0;
    let settled = false;
    globalThis.setTimeout = (callback, delay) => {
      scheduledDelay = delay;
      runDeadline = callback;
      return timeoutHandle;
    };
    globalThis.clearTimeout = handle => {
      assert.equal(handle, timeoutHandle);
      deadlineCleared = true;
    };
    globalThis.fetch = async (_url, options) => {
      signal = options.signal;
      const stall = () => new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          aborts++;
          reject(signal.reason);
        }, { once: true });
        wakeStall();
      });
      return phase === "fetch" ? stall() : {
        ok: true, headers: new Headers(), body: { getReader: () => ({ read: stall }) },
      };
    };

    const { initAdaptiveWordAudio: stalled } = await import("../src/adaptiveWordAudio.js?stall=" + phase);
    const pending = stalled(indexed()).then(() => { settled = true; });
    await enteredStall;
    assert.equal(scheduledDelay, 3000, phase + " needs the 3-second deadline");
    assert.equal(aborts, 0, "deadline must not abort early");
    assert.equal(settled, false, "request must still be waiting");
    runDeadline();
    await pending;
    assert.equal(signal.aborted, true);
    assert.equal(aborts, 1, "abort must reach the stalled " + phase);
    assert.equal(deadlineCleared, true);
  }
} finally {
  globalThis.setTimeout = savedSetTimeout;
  globalThis.clearTimeout = savedClearTimeout;
  globalThis.fetch = savedFetch;
}
console.log("Adaptive audio aborts both stalled fetches and stalled body reads at its deadline");
