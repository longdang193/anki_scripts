import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);

assert.match(player, /function findActivePlayerRoot\(\)/,
  "player initialization must resolve the active card DOM root explicitly");
assert.match(player, /querySelectorAll\("#waveform"\)/,
  "player initialization must inspect all transient card waveform nodes");
assert.match(player, /\.filter\(\(el\) => el\.isConnected\)/,
  "player initialization must ignore detached card DOM nodes");
assert.match(player, /candidates\[candidates\.length - 1\]/,
  "player initialization must prefer the newest connected card DOM when cards overlap");
assert.match(player, /const playerRoot\s*=\s*findActivePlayerRoot\(\);/,
  "player controls and waveform must be scoped to the same active card root");
assert.match(player, /const el = playerContainer;/,
  "sticky sizing must use the same active player root instead of a stale global ID");
assert.doesNotMatch(player, /const wfContainer\s+=\s+\$\("waveform"\);/,
  "player must not bind to document.getElementById's first transient waveform");

console.log("WaveSurfer active DOM selection contract tests passed");
