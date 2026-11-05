import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const playerPath = path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js");
const player = fs.readFileSync(playerPath, "utf8");

assert.match(player, /const registryEntry = \{ token, ws, audio, container: wfContainer, cleanup: null \};/,
  "each WaveSurfer instance must register its owned cleanup callback");
assert.match(player, /registryEntry\.cleanup = killSelf;/,
  "the global registry must use the instance-local teardown path");
assert.match(player, /container: wfContainer/,
  "WaveSurfer must bind to the captured current waveform element");
assert.match(player, /new MutationObserver\(\(\) => \{/,
  "the registry must observe card DOM replacement when the next card has no player");
assert.match(player, /if \(!item\.container\?\.isConnected\) item\.cleanup\?\.\(\);/,
  "disconnected player containers must be torn down");
assert.match(player, /let killed = false;\s*function killSelf\(\) \{\s*if \(killed\) return;/s,
  "instance teardown must be idempotent");
assert.match(player, /while \(S\.cleanups\.length\)/,
  "teardown must release registered listeners before destroying WaveSurfer");
assert.match(player, /registerCancel:\s*\(cancel\) => addCleanup\(cancel\)/,
  "local waveform requests must be owned by instance teardown");
assert.match(player, /xhr\.abort\(\)/,
  "local waveform requests must be cancellable during card transitions");
assert.match(player, /if \(!isActive\(\) \|\| error\?\.name === "AbortError"\) return;/,
  "stale or cancelled waveform loads must not restart fallback work");
assert.match(player, /URL\.revokeObjectURL\(mediaSrc\)/,
  "teardown must release blob-backed media URLs");
assert.match(player, /addCleanup\(\(\) => removeEventListener\("pagehide", handlePageHide\)\)/,
  "card teardown must remove its pagehide listener");
assert.match(player, /S\._kill\?\.\(\);\s*S\.ws = null;\s*S\.regions = null;\s*S\.region = null;\s*S\.audio = null;/s,
  "loadNewAudio must tear down the current instance before rebuilding it");
assert.match(player, /activeGen = \(window\.__ankiWaveGen \|\| 0\) \+ 1;\s*window\.__ankiWaveGen = activeGen;/s,
  "loadNewAudio must invalidate late async events from the previous instance");
assert.doesNotMatch(player, /document\.querySelectorAll\("audio,video"\)/,
  "player lifecycle must not mutate unrelated document media");

console.log("WaveSurfer lifecycle contract tests passed");
