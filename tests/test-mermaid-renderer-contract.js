import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const renderer = fs.readFileSync(
  path.join(rootDir, "src", "mermaidRenderer.js"),
  "utf8"
);
const deployment = JSON.parse(
  fs.readFileSync(path.join(rootDir, "tools", "deploy-config.json"), "utf8")
);
const clozeAnything05 = fs.readFileSync(
  path.join(rootDir, "packages", "cloze_anything", "_cloze_anything_0.5.js"),
  "utf8"
);

assert.match(renderer, /pre > code\.mermaid/);
assert.match(renderer, /codeBlock\.textContent\.trim\(\)/);
assert.match(renderer, /function loadMermaid\(\)/);
assert.match(renderer, /script\.src = "_mermaid\.min\.js"/);
assert.match(renderer, /existing\.remove\(\)/);
assert.match(renderer, /globalThis\.mermaid/);
assert.match(renderer, /mermaid\.initialize/);
assert.match(renderer, /mermaid\.render\(renderId, source\)/);
assert.doesNotMatch(renderer, /window\.mermaid\.run\(\{ nodes \}\)/);
assert.match(renderer, /securityLevel: "strict"/);
assert.match(renderer, /nightMode/);
assert.match(renderer, /theme: darkMode \? "dark" : "base"/);
assert.match(renderer, /current-cloze/);
assert.match(renderer, /function highlightClozeText\(container, clozeTexts, darkMode\)/);
assert.match(renderer, /function replaceTextTokens\(container, replacements, darkMode(?:, inputValues)?\)/);
assert.match(renderer, /function cleanupMermaidArtifacts\(container, renderId\)/);
assert.match(renderer, /wrapper\?\.firstElementChild === renderedSvg/);
assert.match(renderer, /anki:cloze-content-updated/);
assert.match(renderer, /__ankiMermaidRendererState/);
assert.doesNotMatch(renderer, /\[id\^="anki-mermaid-"\]/);
assert.match(renderer, /anki-mermaid-cloze-text/);
assert.match(renderer, /anki-mermaid-cloze-placeholder/);
assert.match(renderer, /#ff4500/);
assert.match(renderer, /#b00020/);
assert.match(renderer, /kind: "placeholder"/);
assert.doesNotMatch(renderer, /waitForClozeReady/);
assert.match(renderer, /Mermaid block rendering failed/);
assert.doesNotMatch(renderer, /classDef ankiCurrentCloze/);
assert.equal(deployment.sharedScripts["src/mermaidRenderer.js"], "_mermaidRenderer_v2.js");
assert.equal(
  deployment.packages.mermaid.scripts[
    "packages/mermaid_anki/src/_mermaid.min.js"
  ],
  "_mermaid.min.js"
);
assert.equal(
  deployment.sharedScripts["packages/cloze_anything/_cloze_anything_0.5.js"],
  "_cloze_anything_0.5.js"
);
assert.match(clozeAnything05, /PROFILE_REGISTRY/);
assert.match(clozeAnything05, /INSTARTc\(\\d\+\)/);
assert.match(clozeAnything05, /anki:cloze-content-updated/);

console.log("Mermaid renderer contract tests passed");
