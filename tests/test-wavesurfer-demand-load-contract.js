import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);

const createStart = player.indexOf("function createWaveSurfer(url)");
const controlsStart = player.indexOf("/* ---------- Controls (public API) ---------- */", createStart);
const createWaveSurferBody = createStart >= 0 && controlsStart > createStart
  ? player.slice(createStart, controlsStart)
  : null;
const demandLoadStart = createWaveSurferBody?.indexOf("const ensureWaveformLoaded = () =>") ?? -1;
const eagerCreationBody = demandLoadStart >= 0
  ? createWaveSurferBody.slice(0, demandLoadStart)
  : createWaveSurferBody;

assert.ok(createWaveSurferBody, "WaveSurfer creation body must remain discoverable");
assert.match(
  player,
  /const ensureWaveformLoaded = \(\) =>/,
  "WaveSurfer must expose one loading owner for waveform media"
);
assert.doesNotMatch(
  eagerCreationBody,
  /loadWaveformSource\(ws, url/,
  "card initialization must not decode duplicate waveform media eagerly"
);
assert.match(
  player,
  /ensureWaveformLoaded\(\)\.catch\(/,
  "WaveSurfer must load waveform media during initial player boot"
);
assert.equal(
  [...player.matchAll(/= loadWaveformSource\(ws, url/g)].length,
  1,
  "the selected eager loading policy must have one waveform load owner"
);

console.log("WaveSurfer loading policy contract tests passed");
