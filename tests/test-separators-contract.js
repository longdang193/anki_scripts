import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(rootDir, "src", "separators.js"), "utf8");

assert.match(source, /querySelectorAll\("br"\)/,
  "separators must support Anki fields rendered with br elements");
assert.match(source, /BLOCK_TAGS/,
  "separators must recognize block-element line rendering");
assert.match(source, /insertBetweenBlockSiblings/,
  "separators must insert separators between sibling block lines");
assert.match(source, /parent\.insertBefore\(createSeparator\(itemClass\), next\)/,
  "separators must preserve block content while inserting the divider");
assert.match(
  source,
  /\.filter\(\s*\(child\) =>\s*BLOCK_TAGS\.has\(child\.tagName\) && !child\.classList\.contains\(itemClass\)\s*\)/s,
  "separators must not treat generated separators as block content"
);

console.log("Separator contract tests passed");
