import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(
  path.join(rootDir, "note_types", "german_vocab", "german_vocab_card_1_02_back.html"),
  "utf8"
);

assert.match(template, /const original = el\.innerHTML;/,
  "WORD back note-link rendering must capture the existing HTML");
assert.match(template, /const rendered = original\.replace\(/,
  "WORD back note-link rendering must compute the replacement separately");
assert.match(template, /if \(rendered !== original\) el\.innerHTML = rendered;/,
  "WORD back note-link rendering must not reparse unchanged linkRender DOM");

console.log("German vocab note-link rendering contract tests passed");
