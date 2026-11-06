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

await fs.rm(tempDir, { recursive: true, force: true });

console.log("Hint reveal target matching regression tests passed");
