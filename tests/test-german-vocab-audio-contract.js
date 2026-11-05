import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templates = [
  "note_types/german_vocab/german_vocab_card_1_01_front.html",
  "note_types/german_vocab/german_vocab_card_1_02_back.html",
  "note_types/german_vocab/german_vocab_card_5_01_front.html"
];

for (const relativePath of templates) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.doesNotMatch(template, /audiomoney/,
    `${relativePath} must not depend on the audiomoney element id`);
  assert.doesNotMatch(template, /\\n/,
    `${relativePath} must not contain a literal backslash-n text node`);
}

const listeningBack = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_1_02_back.html"),
  "utf8"
);

assert.match(listeningBack, /\{\{word_audio\}\}/,
  "VOCAB German LISTENING back must render word_audio");
assert.match(listeningBack, /\{\{de_1_audio\}\}/,
  "VOCAB German LISTENING back must retain de_1_audio");

console.log("German vocab native audio contract tests passed");
