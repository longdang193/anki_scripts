import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const expectedExports = {
  "src/audioAutoplay.js": ["initPronunciationAutoplay"],
  "src/audioReplay.js": ["initAudioReplay"],
  "src/contextHighlighter.js": ["boldMatchingContext"],
  "src/pronunciationTooltips.js": ["wrapPronunciations"],
  "src/separators.js": ["applySeparators"]
};

for (const [relativePath, names] of Object.entries(expectedExports)) {
  const source = fs.readFileSync(path.join(rootDir, relativePath), "utf8");
  for (const name of names) {
    assert.match(
      source,
      new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\b`),
      `${relativePath} must export ${name}`
    );
  }
}

console.log("Shared script export tests passed");
