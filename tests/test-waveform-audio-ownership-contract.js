import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templates = [
  ["note_types/german_vocab/german_vocab_card_1_01_front.html", "word_audio", "word_wave", "native"],
  ["note_types/german_vocab/german_vocab_card_1_02_back.html", "word_audio", "word_wave", "replay"],
  ["note_types/german_vocab/german_vocab_card_5_01_front.html", "de_1_audio", "de_1_wave", "replay"],
  ["note_types/speaking_a2/ex_1_back.html", "de_1_audio", "de_1_wave", "autoplay"],
  ["note_types/speaking_a2/ex_1_back_reversed.html", "en_1_audio", "en_1_wave", "autoplay"]
];

for (const [relativePath, audioField, waveField, audioMode] of templates) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.match(template, new RegExp(`\\{\\{${audioField}\\}\\}`),
    `${relativePath} must retain native ${audioField} playback`);
  assert.match(template, new RegExp(`wave:\\s*"\\{\\{${waveField}\\}\\}"\\.trim\\(\\),`),
    `${relativePath} must pass raw ${waveField} to WaveSurfer`);

  if (audioMode === "autoplay") {
    assert.match(template, /initPronunciationAutoplay\(/,
      `${relativePath} must preserve native audio autoplay ownership`);
  } else if (audioMode === "replay") {
    assert.match(template, /initAudioReplay\(/,
      `${relativePath} must preserve native audio replay ownership`);
    assert.doesNotMatch(template, /initPronunciationAutoplay\(/,
      `${relativePath} must not start a second audio stream beside WaveSurfer`);
  } else {
    assert.doesNotMatch(template, /initAudioReplay\(|initPronunciationAutoplay\(/,
      `${relativePath} must leave audio autoplay to AnkiDroid/Anki native playback`);
  }
}

console.log("Waveform audio ownership contract tests passed");
