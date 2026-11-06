import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templates = [
  ["note_types/german_vocab/german_vocab_card_1_01_front.html", "word_audio", "word_wave", true],
  ["note_types/german_vocab/german_vocab_card_1_02_back.html", "word_audio", "word_wave", true],
  ["note_types/german_vocab/german_vocab_card_5_01_front.html", "de_1_audio", "de_1_wave", false],
  ["note_types/speaking_a2/ex_1_back.html", "de_1_audio", "de_1_wave", true],
  ["note_types/speaking_a2/ex_1_back_reversed.html", "en_1_audio", "en_1_wave", true]
];

for (const [relativePath, audioField, waveField, hasCompetingAutoplay] of templates) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.match(template, new RegExp(`\\{\\{${audioField}\\}\\}`),
    `${relativePath} must retain native ${audioField} playback`);
  assert.match(template, new RegExp(`wave:\\s*"\\{\\{${waveField}\\}\\}"\\.trim\\(\\),`),
    `${relativePath} must pass raw ${waveField} to WaveSurfer`);

  if (hasCompetingAutoplay) {
    assert.match(template, /initPronunciationAutoplay\(/,
      `${relativePath} must preserve native audio autoplay ownership`);
  } else {
    assert.match(template, /initAudioReplay\(/,
      `${relativePath} must preserve native audio replay ownership`);
    assert.doesNotMatch(template, /initPronunciationAutoplay\(/,
      `${relativePath} must not start a second audio stream beside WaveSurfer`);
  }
}

console.log("Waveform audio ownership contract tests passed");
