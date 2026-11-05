import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templates = [
  "note_types/german_vocab/german_vocab_card_1_01_front.html",
  "note_types/german_vocab/german_vocab_card_1_02_back.html"
];

for (const relativePath of templates) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.match(template, /\{\{#word_audio\}\}/,
    `${relativePath} must render the player when word_audio exists`);
  assert.match(template, /wave:\s*"\{\{word_wave\}\}"\.trim\(\)\s*\|\|\s*"\{\{word_audio\}\}"\.trim\(\)/,
    `${relativePath} must fall back to word_audio when word_wave is empty`);
  assert.doesNotMatch(template, /id="nextMarkButton"/,
    `${relativePath} must omit the removed Next Mark media-bar button`);
}

console.log("German vocab WORD waveform contract tests passed");
