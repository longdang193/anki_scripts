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
globalThis.fetch = async () => ++requests === 1
  ? new Response("", { status: 404 })
  : new Response(JSON.stringify({ version: 1, entries: {} }));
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
