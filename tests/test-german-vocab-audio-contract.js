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

const listeningFront = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_5_01_front.html"),
  "utf8"
);

assert.match(listeningBack, /\{\{word_audio\}\}/,
  "VOCAB German LISTENING back must render word_audio");
assert.match(listeningBack, /\{\{de_1_audio\}\}/,
  "VOCAB German LISTENING back must retain de_1_audio");
assert.match(listeningFront, /Show Hint \(8\)/,
  "VOCAB German LISTENING must advertise 8 for hint reveal");
assert.match(listeningFront, /keyboardKey:\s*["']8["']/,
  "VOCAB German LISTENING must bind hint reveal to key 8");
assert.match(listeningFront, /initAudioReplay\(\{ selector: "\.sa2-audio-container", key: "9" \}\)/,
  "VOCAB German LISTENING must bind key 9 to native audio replay");
assert.match(listeningBack, /initAudioReplay\(\{ selector: "\.gv-context-audio, \.gv-pronunciation", key: "9" \}\)/,
  "VOCAB German backs must replay the first native audio block with key 9");

console.log("German vocab native audio contract tests passed");
