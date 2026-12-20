import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(rootDir, "src/hintReveal.js"), "utf8");

assert.match(
  source,
  /if \(tagName === "br"\) \{\s*text \+= "\\n";/,
  "progressive hint matching must treat br elements as logical newlines"
);
assert.match(
  source,
  /textSegments\.push\(\{ node, start, end: text\.length \}\)/,
  "progressive hint reveal must map logical text back to original text nodes"
);

console.log("Hint reveal line-break regression tests passed");
