import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src", "pronunciationTooltips.js");
const source = fs.readFileSync(sourcePath, "utf8");

assert.match(source, /getTextNodes\(element\)\.forEach\(/,
  "tooltip conversion must traverse stable text-node snapshots");
assert.match(source, /node\.parentNode\.replaceChild\(fragment, node\)/,
  "tooltip conversion must replace only matched text nodes");
assert.match(source, /tooltip\.textContent = content\.trim\(\)/,
  "tooltip content must be inserted as text rather than reparsed HTML");
assert.doesNotMatch(source, /element\.innerHTML\s*=/,
  "tooltip conversion must not rebuild the entire root subtree");

console.log("Pronunciation tooltip contract tests passed");
