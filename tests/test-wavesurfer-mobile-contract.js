import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);
const css = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.css"),
  "utf8"
);

assert.match(player, /new XMLHttpRequest\(\)/,
  "mobile/file waveform loading must provide an XHR fallback for local media");
assert.match(player, /ws\.loadBlob\(/,
  "the XHR fallback must pass the media bytes to WaveSurfer for decoding");
assert.match(player, /isAndroid.*isFileBackedPage|isFileBackedPage.*isAndroid/s,
  "the local-media fallback must be scoped to Android or file-backed cards");

assert.match(css, /grid-template-columns:repeat\(2,1fr\)/,
  "mobile controls must use two equal columns");
assert.match(css, /"speed\s+speed"[\s\S]*"wave\s+wave"[\s\S]*"play\s+prev"/,
  "all mobile grid rows must match the two-column layout");
assert.match(css, /"play\s+prev"/,
  "mobile controls must allocate half to Play/Pause and half to Prev Mark");
assert.doesNotMatch(css, /#nextMarkButton|player--without-next-mark/,
  "the removed Next Mark control must not affect mobile layout state");
assert.doesNotMatch(player, /nextMarkButton/,
  "the player must not query or bind the removed Next Mark control");
assert.match(css, /#skipBackwardButton[\s\S]*display:none !important/s,
  "mobile must hide the redundant skip-backward button when Prev exists");
assert.match(css, /#stopButton[\s\S]*display:none !important/s,
  "mobile must hide Stop");
assert.match(css, /#resetRegionButton[\s\S]*display:none !important/s,
  "mobile must hide Reset Region");
assert.doesNotMatch(css, /content-visibility\s*:\s*auto/,
  "the WaveSurfer player must not let a WebView skip its dynamically painted canvas");
assert.doesNotMatch(css, /contain\s*:\s*layout\s+paint\s+style/,
  "the WaveSurfer player must not use paint containment that can hide a mobile canvas");

console.log("WaveSurfer mobile contract tests passed");
