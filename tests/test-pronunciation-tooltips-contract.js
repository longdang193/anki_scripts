import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src", "pronunciationTooltips.js");
const source = fs.readFileSync(sourcePath, "utf8");

assert.match(source, /textRuns\(root\)/,
  "tooltip conversion must inspect text nodes inside bounded text runs of each root");
assert.match(source, /doc\.createRange\(\)/,
  "tooltip conversion must support markers split across inline elements");
assert.match(source, /range\.deleteContents\(\)/,
  "tooltip conversion must remove the complete marker range");
assert.match(source, /range\.insertNode\(/,
  "tooltip conversion must insert tooltip at the marker start");
assert.match(source, /tooltip\.textContent = content\.trim\(\)/,
  "tooltip content must be inserted as text rather than reparsed HTML");
assert.doesNotMatch(source, /element\.innerHTML\s*=/,
  "tooltip conversion must not rebuild the entire root subtree");

console.log("Pronunciation tooltip contract tests passed");
