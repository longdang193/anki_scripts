import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const listeners = new Map();
let playCount = 0;
let prevented = false;
const soundLink = { click: () => { playCount += 1; } };

globalThis.document = {
  addEventListener: (type, handler) => listeners.set(type, handler),
  removeEventListener: (type, handler) => {
    if (listeners.get(type) === handler) listeners.delete(type);
  },
  querySelector: () => ({ querySelector: () => soundLink })
};

const { initAudioReplay } = await import(
  `${pathToFileURL("src/audioAutoplay.js").href}?test=${Date.now()}`
);
const cleanup = initAudioReplay({ selector: "#audiomoney", key: "9" });
const replay = listeners.get("keydown");

replay({
  key: "9",
  target: { tagName: "BODY" },
  preventDefault: () => { prevented = true; }
});
assert.equal(playCount, 1);
assert.equal(prevented, true);

replay({
  key: "9",
  target: { tagName: "INPUT" },
  preventDefault: () => { throw new Error("input shortcut should be ignored"); }
});
assert.equal(playCount, 1);

cleanup();
assert.equal(listeners.has("keydown"), false);
console.log("✅ Audio replay shortcut runtime check passes");
