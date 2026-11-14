import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateRoots = ["note_types/german_vocab", "note_types/TF"];

function collectTemplates(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectTemplates(fullPath);
    return entry.name.endsWith(".html") ? [fullPath] : [];
  });
}

for (const relativeRoot of templateRoots) {
  for (const filePath of collectTemplates(path.join(rootDir, relativeRoot))) {
    const template = fs.readFileSync(filePath, "utf8");
    if (!template.includes("initAudioReplay")) continue;

    assert.match(template, /import\s*\{\s*initAudioReplay\s*\}\s*from\s*["']\.\/\_audioReplay\.js["'];/,
      `${path.relative(rootDir, filePath)} must import the dedicated audio replay module`);
    assert.doesNotMatch(template, /import\s*\{[^}]*initAudioReplay[^}]*\}\s*from\s*["']\.\/\_audioAutoplay\.js["'];/,
      `${path.relative(rootDir, filePath)} must not assign keyboard replay to legacy autoplay`);
  }
}

console.log("Audio replay template ownership tests passed");
