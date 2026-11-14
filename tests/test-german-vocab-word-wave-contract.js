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

  assert.match(template, /\{\{#word_wave\}\}/,
    `${relativePath} must render the player only when a raw waveform filename exists`);
  assert.match(template, /\{\{word_audio\}\}/,
    `${relativePath} must retain Anki's native word audio block`);
  assert.match(template, /wave:\s*"\{\{word_wave\}\}"\.trim\(\),/,
    `${relativePath} must pass the raw word_wave filename to WaveSurfer`);
  assert.doesNotMatch(template, /id="nextMarkButton"/,
    `${relativePath} must omit the removed Next Mark media-bar button`);
}

const wordFront = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_1_01_front.html"),
  "utf8"
);
assert.doesNotMatch(wordFront, /_gv_(?:audioAutoplay|contextHighlighter|pronunciationTooltips)\.js/,
  "German vocab WORD front must use canonical shared module filenames");

const autoplayCall = 'initPronunciationAutoplay({ selector: ".gv-pronunciation" });';
const autoplayPosition = wordFront.indexOf(autoplayCall);
const waveGateStart = wordFront.indexOf("{{#word_wave}}");
assert.ok(
  autoplayPosition >= 0 && autoplayPosition < waveGateStart,
  "German vocab WORD front must keep native audio autoplay before the optional WaveSurfer player"
);

console.log("German vocab WORD waveform contract tests passed");
