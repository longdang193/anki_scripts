import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);

assert.match(
  player,
  /getBoundingClientRect(?:\?\.)?\(\)/,
  "WaveSurfer must inspect the rendered waveform layout before creating the player"
);
assert.match(
  player,
  /if \(rect\?\.width > 0\) \{[\s\S]*?createWaveSurfer\(audioUrl\);[\s\S]*?requestAnimationFrame\(check\)/,
  "WaveSurfer must wait for a non-zero waveform width on the first card"
);
assert.match(
  player,
  /function waitForWaveformLayout[\s\S]*?waitForWaveformLayout\(\);/s,
  "player boot must use the layout wait path"
);
assert.match(
  player,
  /function createWaveSurfer[\s\S]*?ensureWaveformLoaded\(\)\.catch\(/,
  "initial WaveSurfer boot must load and decode the waveform without user interaction"
);
assert.doesNotMatch(
  player,
  /waveformLoadPromise = loadWaveformSource\([\s\S]*?\.then\(\(\) => \{[\s\S]*?ws\.once\("ready"/s,
  "waveform loading must not wait for a ready event that already fired"
);

console.log("WaveSurfer first-render contract tests passed");
