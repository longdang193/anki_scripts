import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);
const loader = player.match(
  /function loadWaveformSource[\s\S]*?\/\* ------------------------------ Global kill switch/
)?.[0];

assert.ok(loader, "the shared waveform loader must remain present");
assert.match(loader, /xhr\.responseType = "blob"/,
  "waveform loading must fetch audio bytes as a Blob");
assert.match(loader, /ws\.loadBlob\(blob\)/,
  "waveform loading must pass decoded bytes to WaveSurfer");
assert.doesNotMatch(loader, /if \(!useLocalMediaLoader\) return ws\.load\(url\);/,
  "standard cards must not bypass Blob decoding with WaveSurfer's URL loader");

console.log("WaveSurfer waveform source contract tests passed");
