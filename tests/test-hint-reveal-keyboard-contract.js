import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(rootDir, "src/hintReveal.js"), "utf8");

const earlyQueueIndex = source.indexOf("pendingKeyboardPresses");
const excludeLoadIndex = source.indexOf(
  "finalExcludeWords = await loadExcludeWords(DEFAULT_EXCLUDE_FILE, true)"
);

assert.ok(
  earlyQueueIndex >= 0 && earlyQueueIndex < excludeLoadIndex,
  "hint reveal must queue keyboard presses before async exclude-word loading"
);
assert.match(
  source,
  /pendingKeyboardPresses\.count\s*\+=\s*1/,
  "hint reveal must count key presses received during async initialization"
);
assert.match(
  source,
  /event\.code[\s\S]*digit/i,
  "hint reveal must support physical digit keys reported by Android WebView"
);
assert.match(
  source,
  /for \(let index = 0; index < pendingKeyboardPresses\.count; index\+\+\)\s*\{\s*cachedButton\.click\(\);/s,
  "hint reveal must replay queued presses after the button handler is ready"
);

console.log("Hint reveal keyboard initialization contract tests passed");
