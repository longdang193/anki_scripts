import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rendererPath = path.join(rootDir, "src", "noteLinkRenderer.js");
const config = JSON.parse(fs.readFileSync(path.join(rootDir, "tools", "deploy-config.json"), "utf8"));

assert.ok(fs.existsSync(rendererPath), "note-link rendering must have one shared source module");
assert.equal(config.sharedScripts?.["src/noteLinkRenderer.js"], "_noteLinkRenderer.js",
  "the shared note-link renderer must be deployed to Anki media");

const front = fs.readFileSync(
  path.join(rootDir, "note_types", "german_vocab", "german_vocab_card_2_reversed_01_front.html"),
  "utf8"
);
assert.match(front, /import \{ renderNoteLinks \} from "\.\/\_noteLinkRenderer\.js";/,
  "WORD_(REVERSE) front must import the shared note-link renderer");
assert.match(front, /const hideTargetValues = \["word", "base", "variants"\]\.map\(readValue\);/,
  "WORD_(REVERSE) front must use PR #29 direct hint targets");
assert.match(front, /excludeWords: \{ source: "file", filePath: "_blur-exclude-words\.txt" \}/,
  "WORD_(REVERSE) front must preserve the live blur exclusion list");
for (const field of ["meaning", "meaning2", "meaning3", "meaning4", "contextShuffled", "contextDe2", "contextDe3", "contextDe4"]) {
  assert.match(front, new RegExp(`#${field}`), `WORD_(REVERSE) front must include ${field} in its eligible link fields`);
}
for (const field of ["de_1", "de_2", "de_3", "de_4", "en_1", "en_2", "en_3", "en_4"]) {
  assert.ok(front.includes(`{{${field}}}`), `WORD_(REVERSE) front must render ${field}`);
}
assert.match(front, /\.gv-meaning-translation/, "WORD_(REVERSE) translations must be eligible for note-link rendering");
assert.doesNotMatch(front.match(/<section id="gv-data-cache"[\s\S]*?<\/section>/)?.[0] || "", /renderNoteLinks/,
  "hidden hint-target cache fields must not be sent to note-link rendering");

const germanVocabDir = path.join(rootDir, "note_types", "german_vocab");
const migratedBacks = [
  "german_vocab_card_1_02_back.html",
  "german_vocab_card_2_reversed_02_back.html",
  "german_vocab_card_5_02_back.html",
  "german_vocab_image_q_02_back.html",
  "german_vocab_other_1_02_back.html",
  "german_vocab_other_2_02_back.html",
  "german_vocab_other_3_02_back.html",
  "german_vocab_other_4_02_back.html",
  "german_vocab_other_5_02_back.html"
];
for (const filename of migratedBacks) {
  const template = fs.readFileSync(path.join(germanVocabDir, filename), "utf8");
  assert.match(template, /import \{ renderNoteLinks \} from "\.\/\_noteLinkRenderer\.js";/,
    `${filename} must use the shared note-link renderer`);
  assert.match(template, /renderNoteLinks\(document, \["\.linkRender"\]\);/,
    `${filename} must invoke the shared note-link renderer for its existing displayed fields`);
  assert.doesNotMatch(template, /enableNoteLinks|nid\(\d\{13\}\)/,
    `${filename} must not retain an inline second note-link implementation`);
}

const noteFieldByTemplate = new Map([
  ["german_vocab_other_1_02_back.html", "other_1_note"],
  ["german_vocab_other_2_02_back.html", "other_2_note"],
  ["german_vocab_other_3_02_back.html", "other_3_note"],
  ["german_vocab_other_4_02_back.html", "other_4_note"],
  ["german_vocab_other_5_02_back.html", "other_5_note"]
]);
for (const [filename, field] of noteFieldByTemplate) {
  const template = fs.readFileSync(path.join(germanVocabDir, filename), "utf8");
  const start = template.indexOf(`{{#${field}}}`);
  const end = template.indexOf(`{{/${field}}}`, start);
  assert.ok(start >= 0 && end > start, `${filename} must render ${field}`);
  const fieldBlock = template.slice(start, end);
  assert.match(fieldBlock, /class="[^"]*\blinkRender\b[^"]*"/,
    `${filename} must make ${field} eligible for note-link rendering`);
}

console.log("German vocab note-link rendering contract tests passed");
