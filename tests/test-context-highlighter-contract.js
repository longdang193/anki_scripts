import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(rootDir, "src", "contextHighlighter.js");
const source = fs.readFileSync(sourcePath, "utf8");
const isolatedSource = source.replace(
  /^import .* from "\.\/_domUtils\.js";\s*/m,
  ""
);
const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(isolatedSource)}`;
const { buildWordsList } = await import(moduleUrl);

assert.deepEqual(
  buildWordsList({ word: "bis hin zu ..." }),
  ["bis hin zu"],
  "trailing ASCII ellipsis must not prevent phrase matching"
);
assert.deepEqual(
  buildWordsList({ word: "bis hin zu …" }),
  ["bis hin zu"],
  "trailing Unicode ellipsis must not prevent phrase matching"
);

assert.match(source, /getTextNodes\(element\)\.forEach\(/,
  "context highlighting must snapshot text nodes before replacing them");
assert.doesNotMatch(source, /document\.createTreeWalker\(/,
  "context highlighting must not mutate a live TreeWalker traversal");

console.log("Context highlighter contract tests passed");
