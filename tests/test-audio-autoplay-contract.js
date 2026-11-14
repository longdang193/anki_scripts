import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src", "audioAutoplay.js");
const source = fs.readFileSync(sourcePath, "utf8");

assert.doesNotMatch(source, /export\s+function\s+initAudioReplay\b/,
  "legacy autoplay must not own keyboard replay");

assert.match(source, /const pronunciationAutoplayRegistry = new Map\(\);/,
  "pronunciation autoplay must keep one cleanup owner per selector");
assert.match(source, /pronunciationAutoplayRegistry\.get\(selector\)\?\.\(\);/,
  "reinitialization must clean up the prior selector registration");
assert.match(source, /document\.readyState === "loading"/,
  "autoplay must defer only while the DOM is still loading");
assert.match(source, /else \{\s*run\(\);\s*\}/s,
  "interactive and complete DOM states must schedule playback immediately");
assert.match(source, /cancelAnimationFrame\(frameId\)/,
  "autoplay cleanup must cancel a pending frame");
assert.match(source, /hookList\.splice\(index, 1\)/,
  "autoplay cleanup must remove its exact onShownHook callback");
assert.match(source, /return cleanup;/,
  "autoplay initialization must expose cleanup to its caller");

console.log("Audio autoplay contract tests passed");
