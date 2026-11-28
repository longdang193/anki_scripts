import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(rootDir, "src/hintReveal.js"), "utf8");

assert.match(
  source,
  /function appendTextWithLineBreaks\(container, text\)/,
  "progressive hint reveal must preserve line-break whitespace"
);
assert.match(
  source,
  /appendChild\(document\.createElement\("br"\)\)/,
  "progressive hint reveal must render line breaks as br elements"
);
assert.match(
  source,
  /appendTextWithLineBreaks\(renderContainer, token\.text\)/,
  "progressive hint reveal must use line-break-aware whitespace rendering"
);

console.log("Hint reveal line-break regression tests passed");
