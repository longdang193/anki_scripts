import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const playerPath = path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js");
const cssPath = path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.css");
const player = fs.readFileSync(playerPath, "utf8");
const css = fs.readFileSync(cssPath, "utf8");

assert.match(player, /timestampEl\.textContent = "0\.0";/,
  "the shared player must own the initial timestamp value");
assert.match(css, /#timestamp\{\s*display:none;\s*\}/,
  "mobile must hide the timestamp label");
assert.match(css, /grid-template-areas:\s*"speed\s+speed"\s*"wave\s+wave"\s*"play\s+prev"/,
  "mobile must remove the timestamp grid row when it is hidden");

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(entryPath);
    else if (entry.name.endsWith(".html")) {
      const template = fs.readFileSync(entryPath, "utf8");
      if (!template.includes('id="timestamp"')) continue;
      assert.match(template, /id="timestamp">\s*<\/div>/,
        `${path.relative(rootDir, entryPath)} must leave timestamp content to the shared player`);
      assert.doesNotMatch(template, /Current Time:\s*0\.00s/,
        `${path.relative(rootDir, entryPath)} must not carry the legacy timestamp label`);
    }
  }
}

visit(path.join(rootDir, "note_types"));
console.log("WaveSurfer timestamp contract tests passed");
