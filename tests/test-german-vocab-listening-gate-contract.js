import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const listeningTemplate = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/german_vocab_card_5_01_front.html"),
  "utf8"
);

assert.match(listeningTemplate, /^\{\{#de_1_wave\}\}/,
  "VOCAB German LISTENING must be gated by de_1_wave");
assert.match(listeningTemplate, /\{\{\/de_1_wave\}\}\s*$/,
  "VOCAB German LISTENING must close the de_1_wave gate");
assert.equal(
  (listeningTemplate.match(/\{\{#de_1_wave\}\}/g) || []).length,
  1,
  "VOCAB German LISTENING must use one waveform gate"
);
assert.doesNotMatch(
  listeningTemplate,
  /initPronunciationAutoplay\(/,
  "VOCAB German LISTENING must not autoplay a second native audio stream beside WaveSurfer"
);
assert.doesNotMatch(listeningTemplate, /\{\{#de_1_speaking\}\}/,
  "VOCAB German LISTENING must not use the SPEAKING field as its card gate");

console.log("German vocab LISTENING gate contract tests passed");
