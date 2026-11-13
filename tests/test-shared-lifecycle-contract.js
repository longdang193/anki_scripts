import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hint = fs.readFileSync(path.join(rootDir, "src", "hintReveal.js"), "utf8");
const conceal = fs.readFileSync(path.join(rootDir, "src", "concealWords.js"), "utf8");
const blur = fs.readFileSync(path.join(rootDir, "src", "blurReveal.js"), "utf8");
const clozeAddon = fs.readFileSync(
  path.join(rootDir, "packages", "cloze_anything", "cloze_anything", "__init__.py"),
  "utf8"
);

assert.match(
  hint,
  /cachedButton\.addEventListener\("click", buttonHandler\)[\s\S]*removeEventListener\("click", buttonHandler\)/,
  "hint reveal must own and remove its button listener"
);
assert.match(
  conceal,
  /return \(\) => \{[\s\S]*revealCleanup\(\)[\s\S]*keyboardCleanup\?\.\(\)/,
  "conceal words must return a cleanup function"
);
assert.match(
  blur,
  /const cachedExcludeWordsPromises = new Map\(\)/,
  "blur exclusion cache must be keyed by filename"
);
assert.match(
  blur,
  /cachedExcludeWordsPromises\.has\(filePath\)[\s\S]*cachedExcludeWordsPromises\.set\(filePath/,
  "blur exclusion cache must use the requested filename"
);
assert.match(
  clozeAddon,
  /CLOZE_PATTERN\s*=\s*re\.compile\([\s\S]*?\\\|\\\(c\(\\d\+\)::/,
  "Cloze add-on must match pipe-delimited cloze syntax"
);
assert.doesNotMatch(
  clozeAddon,
  /except Exception:\s*\n\s*# Suppress any exceptions/,
  "Cloze bridge must not suppress every exception"
);

console.log("Shared lifecycle ownership contract tests passed");
