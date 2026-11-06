import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const speakingCss = fs.readFileSync(
  path.join(rootDir, "note_types/speaking_a2/styles/card-base.css"),
  "utf8"
);
const vocabCss = fs.readFileSync(
  path.join(rootDir, "note_types/german_vocab/styles/card-components.css"),
  "utf8"
);

assert.match(
  speakingCss,
  /\.sa2-audio-container\s*\{[\s\S]*?align-items:\s*center;[\s\S]*?text-align:\s*center;[\s\S]*?width:\s*100%;/,
  "Speaking native audio container must center its control across the card width"
);
assert.match(
  vocabCss,
  /\.gv-context-audio[\s\S]*?text-align:\s*center;/,
  "German VOCAB context audio must center its native control"
);

console.log("Native audio centering contract tests passed");
