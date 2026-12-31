import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "hint-reveal-test-"));

await Promise.all([
  fs.copyFile(
    path.join(rootDir, "src", "hintReveal.js"),
    path.join(tempDir, "hintReveal.mjs")
  ),
  fs.copyFile(
    path.join(rootDir, "src", "blurReveal.js"),
    path.join(tempDir, "_blurReveal.js")
  ),
  fs.copyFile(
    path.join(rootDir, "src", "domUtils.js"),
    path.join(tempDir, "_domUtils.js")
  )
]);

const { buildHintRevealTokens } = await import(
  pathToFileURL(path.join(tempDir, "hintReveal.mjs")).href
);

const tokens = buildHintRevealTokens(
  "Ich schätze, … = Ich nehme an, … / I suppose, …",
  new Set(["ich schätze, …", "ich schätze"])
);

assert.deepEqual(
  tokens.filter((token) => token.shouldConceal).map((token) => token.text),
  ["Ich", "schätze,"],
  "progressive reveal must conceal the multi-word target including punctuation"
);

const overlapping = buildHintRevealTokens(
  "to board a train and heart",
  new Set(["board", "board a train", "art"])
);
assert.deepEqual(
  overlapping.filter((token) => token.shouldConceal).map((token) => token.text),
  ["board", "a", "train"],
  "longest overlapping targets must conceal each whitespace token in the matched phrase without matching inside heart"
);

const unicode = buildHintRevealTokens("Straße fährt", new Set(["straße"]));
assert.deepEqual(
  unicode.filter((token) => token.shouldConceal).map((token) => token.text),
  ["Straße"],
  "target matching must retain Unicode letter boundaries"
);

const emptyTargets = buildHintRevealTokens("Hallo Welt", new Set());
assert.deepEqual(
  emptyTargets.filter((token) => token.shouldConceal).map((token) => token.text),
  ["Hallo", "Welt"],
  "an empty target set must preserve the progressive conceal-all fallback"
);

const noMatch = buildHintRevealTokens("Hallo Welt", new Set(["nicht vorhanden"]));
assert.equal(
  noMatch.some((token) => token.shouldConceal),
  false,
  "a nonempty target set with no match must leave text visible"
);

const blockBoundary = buildHintRevealTokens(
  "Grammarschulden",
  new Set(["schulden"]),
  new Set([7])
);
assert.deepEqual(
  blockBoundary.map((token) => [token.text, token.shouldConceal]),
  [["Grammar", false], ["schulden", true]],
  "block element boundaries must separate adjacent words without adding visible characters"
);

const marked = "__HINT_TOOLTIP_0__";
const mixed = "ab cd" + marked + "ef gh";
const baseOffset = mixed.indexOf(marked);
const mixedTokens = buildHintRevealTokens(mixed, new Set(),
  new Set([mixed.length - 1, baseOffset + marked.length + 1, baseOffset + 2, 4, 2, 1]));
assert.deepEqual(mixedTokens.map(({ text, isWhitespace, isTooltip, shouldConceal }) =>
  [text, isWhitespace, isTooltip, shouldConceal]), [
  ["a", false, false, true], ["b", false, false, true], [" ", true, false, false],
  ["c", false, false, true], ["d", false, false, true], [marked, false, true, false],
  ["e", false, false, true], ["f", false, false, true], [" ", true, false, false],
  ["g", false, false, true], ["h", false, false, true],
], "unsorted block boundaries must advance through whitespace and unsplit tooltips");

const longPassage = "wir gehen heute gemeinsam. ".repeat(5000);
const longTokens = buildHintRevealTokens(longPassage, new Set(["gehen heute", "gehen", "heute", "wir", "gemeinsam"]));
assert.equal(longTokens.filter(token => token.shouldConceal).length, 20000);
assert.equal(longTokens.map(token => token.text).join(""), longPassage);

await fs.rm(tempDir, { recursive: true, force: true });

console.log("Hint reveal target matching regression tests passed");
