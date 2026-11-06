import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const player = fs.readFileSync(
  path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js"),
  "utf8"
);

assert.doesNotMatch(player, /if \(window\.__ankiWaveBooting\) return;/,
  "card reinitialization must not be suppressed by a global booting flag");
assert.match(player, /let activeGen = \(window\.__ankiWaveGen \|\| 0\) \+ 1;\s*window\.__ankiWaveGen = activeGen;/s,
  "each initialization must claim a new generation before card DOM work begins");
assert.match(player, /const boot = \(\) => \{\s*if \(!isActive\(\)\) return;\s*waitForWaveformLayout\(\);/s,
  "a deferred boot must ignore a stale card initialization and wait for layout");
assert.match(player, /__ankiWaveDomReady[\s\S]*requestAnimationFrame[\s\S]*initPlayer\(\{\s*\.\.\.userCfg, __ankiWaveDomReady: true\s*\}\)/,
  "card transitions must settle the replacement DOM before querying the player elements");
assert.match(player, /function waitForWaveformLayout[\s\S]*?getBoundingClientRect(?:\?\.)?\(\)[\s\S]*?requestAnimationFrame\(check\)/s,
  "card transitions must wait for a measurable waveform layout before creating WaveSurfer");
assert.match(player, /if \(!wfContainer\)[\s\S]*if \(findActivePlayerRoot\(\)\)[\s\S]*initPlayer\(userCfg\)[\s\S]*requestAnimationFrame\(retryInit\)/,
  "card transitions must defer initialization until the later waveform markup exists");

console.log("WaveSurfer reinitialization contract tests passed");
