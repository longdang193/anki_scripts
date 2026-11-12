import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const template = fs.readFileSync(
  path.join(rootDir, "note_types", "german_vocab", "german_vocab_card_1_02_back.html"),
  "utf8"
);

assert.match(template, /if \(el\.dataset\.linksRendered === "true"\) return;/,
  "WORD back note-link rendering must be idempotent");
assert.match(template, /const html = el\.innerHTML;/,
  "WORD back note-link rendering must capture the existing HTML");
assert.match(template, /el\.innerHTML = html\.replace\(/,
  "WORD back note-link rendering must replace note links from captured HTML");
assert.match(template, /el\.dataset\.linksRendered = "true";/,
  "WORD back note-link rendering must mark processed elements");

console.log("German vocab note-link rendering contract tests passed");
