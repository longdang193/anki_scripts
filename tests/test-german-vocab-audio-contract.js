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

const reversedBack = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_2_reversed_02_back.html"),
  "utf8"
);

const wordFront = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_1_01_front.html"),
  "utf8"
);

assert.match(wordFront, /\{\{de_1_audio\}\}/,
  "VOCAB German WORD front must render de_1_audio");
assert.match(wordFront, /\{\{word_audio\}\}/,
  "VOCAB German WORD front must render word_audio");
assert.ok(
  wordFront.indexOf("{{de_1_audio}}") < wordFront.indexOf("{{word_audio}}"),
  "VOCAB German WORD front must render de_1_audio before word_audio"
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

assert.equal(
  (reversedBack.match(/<div class="linkRender hide_context"(?: data-gv-pronunciation)?>\{\{edit:meaning(?:_\d)?\}\}<\/div>/g) || []).length,
  4,
  "VOCAB German WORD_(REVERSE) back must keep rich meaning fields in block containers"
);
assert.doesNotMatch(reversedBack, /<span class="linkRender hide_context"(?: data-gv-pronunciation)?>\{\{edit:meaning/,
  "VOCAB German WORD_(REVERSE) back must not wrap rich meaning HTML in span elements"
);

console.log("German vocab native audio contract tests passed");
