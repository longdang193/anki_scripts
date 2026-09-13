import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const noteDir = path.join(root, "note_types", "VOCAB (German) ver 3");
const config = JSON.parse(fs.readFileSync(path.join(root, "tools", "note-type-config.json"), "utf8"));
const deploy = JSON.parse(fs.readFileSync(path.join(root, "tools", "deploy-config.json"), "utf8"));
const noteType = config.note_types.vocab_german_ver_3;

const read = (name) => fs.readFileSync(path.join(noteDir, name), "utf8");
const deployedFiles = new Set();
for (const section of [deploy.sharedScripts, deploy.sharedStyles, deploy.sharedData]) {
  for (const name of Object.values(section ?? {})) deployedFiles.add(name);
}
for (const packageConfig of Object.values(deploy.packages ?? {})) {
  for (const section of Object.values(packageConfig)) {
    for (const name of Object.values(section ?? {})) deployedFiles.add(name);
  }
}

assert.deepEqual(
  noteType.templates.map(({ template_name }) => template_name),
  ["WORD", "WORD_(REVERSE)", "LISTENING", "VARIANT_CLOZE_1", "SPEAKING", "IMAGE_Q", "COLLOCATION_Q_CLOZE_1"]
);
assert.equal(noteType.templates[1].back_template, "word.back.html");
assert.equal(noteType.templates[2].back_template, "word.back.html");
assert.equal(noteType.templates[3].back_template, "variant-cloze.back.html");
assert.equal(noteType.templates[5].back_template, "image-q.back.html");
assert.equal(noteType.templates[6].back_template, "collocation-q-cloze.back.html");
assert.deepEqual(
  noteType.fields.slice(-4).map(({ name }) => name),
  ["image_question", "image_question_note", "collocation", "collocation_note"]
);
assert.equal(noteType.fields.length, 49);
assert.equal(noteType.styling_file, "styles/model-styling.css");

const sharedImports = [
  "_contextHighlighter.js",
  "_pronunciationTooltips.js",
  "_audioAutoplay.js",
  "_separators.js"
];

for (const file of [
  "word.front.html",
  "word.back.html",
  "word-reverse.front.html",
  "listening.front.html",
  "variant-cloze.back.html",
  "variant-cloze.front.html",
  "image-q.front.html",
  "image-q.back.html",
  "collocation-q-cloze.front.html",
  "collocation-q-cloze.back.html",
  "speaking.front.html",
  "speaking.back.html"
]) {
  const html = read(file);
  for (const [, asset] of html.matchAll(/(?:href|src)=["']([^"']+)["']/g)) {
    if (asset.startsWith("http") || asset.startsWith("{{") || asset.startsWith("${") || asset.includes("\\")) continue;
    const filename = path.posix.basename(asset);
    assert.ok(
      deployedFiles.has(filename) || filename.startsWith("_gv_"),
      `${file} references unconfigured asset ${filename}`
    );
  }
}

for (const asset of sharedImports) {
  assert.ok(deployedFiles.has(asset), `shared asset ${asset} is not deployed`);
}
for (const file of ["word.front.html", "word.back.html"]) {
  const html = read(file);
  assert.doesNotMatch(html, /_gv_(?:contextHighlighter|pronunciationTooltips|audioAutoplay|separators)\.js/);
}
assert.doesNotMatch(read("word-reverse.front.html"), /_gv_pronunciationTooltips\.js/);
assert.doesNotMatch(read("word-reverse.front.html"), /wrapPronunciations\([^)]*,\s*true\)/);
assert.doesNotMatch(read("styles/card-components.css"), /\.linkRender\s+span\s*\{/);

const variantClozeFront = read("variant-cloze.front.html");
assert.match(variantClozeFront, /^\{\{#word_variants_question\}\}/);
assert.match(variantClozeFront, /_cloze_anything_0\.5\.js/);
assert.match(variantClozeFront, /id="cloze" data-card="\{\{Card\}\}" data-cloze-profile="basic"/);
assert.match(variantClozeFront, /\{\{edit:word_variants_question\}\}/);
assert.doesNotMatch(variantClozeFront, /split\(['"];['"]\)|variantChosen|blurred-rest/);
const wordBack = read("word.back.html");
assert.doesNotMatch(wordBack, /\{\{\^show_reverse\}\}|\{\{\/show_reverse\}\}/);
assert.doesNotMatch(wordBack, /word_variants_question_note|data-card-template|variantQuestionNote/);
assert.match(wordBack, /<div class="gv-back-side">[\s\S]*<\/div>\s*<\/body>/);
assert.match(wordBack, /const html = el\.innerHTML;/);
assert.match(wordBack, /linksRendered/);
assert.ok(
  wordBack.indexOf("{{de_1_audio}}") < wordBack.indexOf("{{word_audio}}"),
  "back audio order must play de_1_audio before word_audio"
);
assert.doesNotMatch(wordBack, /initPronunciationAutoplay/);
const variantClozeBack = read("variant-cloze.back.html");
assert.match(variantClozeBack, /^<div id="back">/);
assert.match(variantClozeBack, /\{\{FrontSide\}\}/);
assert.match(variantClozeBack, /\{\{#word_variants_question_note\}\}[\s\S]*\{\{\/word_variants_question_note\}\}/);
assert.doesNotMatch(variantClozeBack, /\{\{\^show_reverse\}\}|\{\{\/show_reverse\}\}/);
assert.match(variantClozeBack, /<div class="gv-front-side-answer">\s*\{\{FrontSide\}\}\s*<\/div>/);
assert.match(variantClozeBack, /<div class="gv-back-side">[\s\S]*<\/div>\s*<\/div>\s*<\/body>/);

const imageFront = read("image-q.front.html");
assert.match(imageFront, /^\{\{#image_question\}\}/);
assert.match(imageFront, /\{\{image_question\}\}/);
assert.match(imageFront, /\{\{\/image_question\}\}\s*$/);
const imageBack = read("image-q.back.html");
assert.match(imageBack, /^\{\{#image_question\}\}/);
assert.match(imageBack, /\{\{image_question\}\}/);
assert.match(imageBack, /\{\{#image_question_note\}\}[\s\S]*\{\{\/image_question_note\}\}/);
assert.match(imageBack, /\{\{\/image_question\}\}/);
assert.match(imageBack, /<div class="gv-back-side">[\s\S]*<\/div>\s*<\/body>/);

const collocationClozeFront = read("collocation-q-cloze.front.html");
assert.match(collocationClozeFront, /^\{\{#collocation\}\}/);
assert.match(collocationClozeFront, /_cloze_anything_0\.5\.js/);
assert.match(collocationClozeFront, /id="cloze" data-card="\{\{Card\}\}" data-cloze-profile="basic"/);
assert.match(collocationClozeFront, /\{\{edit:collocation\}\}/);
assert.doesNotMatch(collocationClozeFront, /split\(['"];['"]\)|collocationChosen|blurred-rest/);
const collocationClozeBack = read("collocation-q-cloze.back.html");
assert.match(collocationClozeBack, /^<div id="back">/);
assert.match(collocationClozeBack, /\{\{FrontSide\}\}/);
assert.match(collocationClozeBack, /\{\{#collocation_note\}\}[\s\S]*\{\{\/collocation_note\}\}/);
assert.doesNotMatch(collocationClozeBack, /\{\{#word_variants_question_note\}\}/);
assert.match(collocationClozeBack, /^<div id="back">\s*<div class="gv-front-side-answer">/);
assert.match(collocationClozeBack, /<div class="gv-back-side">[\s\S]*<\/div>\s*<\/div>\s*<\/body>/);
assert.match(
  read("styles/card-components.css"),
  /\.gv-front-side-answer[\s\S]*filter:\s*none\s*!important/
);
assert.match(
  read("styles/card-components.css"),
  /\.gv-back-side \.hide_context[\s\S]*filter:\s*none\s*!important/
);

const hintReveal = fs.readFileSync(path.join(root, "src", "hintReveal.js"), "utf8");
assert.match(hintReveal, /mode\s*!==\s*["']show-all["']/);
assert.match(hintReveal, /querySelectorAll\(["']br["']\)/);
assert.match(hintReveal, /getTextWithLineBreaks\(container\)/);
assert.match(read("styles/card-components.css"), /\.hint-reveal-render\s*\{[\s\S]*white-space:\s*pre-line/);

const autoplay = fs.readFileSync(path.join(root, "src", "audioAutoplay.js"), "utf8");
assert.match(autoplay, /if\s*\(globalThis\.onShownHook\?\.push\)/);
assert.match(autoplay, /else\s*\{[\s\S]*schedulePlay\(play\)/);
assert.match(autoplay, /export function initAudioReplay/);
assert.match(autoplay, /event\.key.*toLowerCase\(\).*!==.*keyLower/);

for (const file of ["word.front.html", "word-reverse.front.html", "speaking.front.html"]) {
  assert.match(read(file), /keyboardKey:\s*["']8["']/);
}

for (const file of ["word.front.html", "word.back.html", "speaking.front.html", "speaking.back.html", "listening.front.html"]) {
  const html = read(file);
  assert.match(html, /initAudioReplay/);
  assert.match(html, /key:\s*["']9["']/);
}

const tooltips = fs.readFileSync(path.join(root, "src", "pronunciationTooltips.js"), "utf8");
assert.match(tooltips, /TOOLTIP_RX\.test\(html\)/);
assert.doesNotMatch(tooltips, /showBullet|•/);
assert.doesNotMatch(
  tooltips,
  /const renderTooltip = \(content\) => `\s*\n/,
  "tooltip markup must not inject line breaks into pre-line reveal containers"
);
const variant = read("variant-cloze.front.html");
assert.match(
  variant,
  /<script type="module">\s+import\s+\{\s*wrapPronunciations\s*\}\s+from\s+["']\.\/\_pronunciationTooltips\.js["'];[\s\S]*function blurMatchingContext/
);
assert.match(variant, /wrapPronunciations\(\)/);
assert.doesNotMatch(variant, /wrapPronunciationsInContexts/);

const speaking = read("speaking.front.html");
assert.equal((speaking.match(/\{\{#de_1_speaking\}\}/g) ?? []).length, 1);
assert.equal((speaking.match(/\{\{\/de_1_speaking\}\}/g) ?? []).length, 1);
assert.match(speaking, /removeEventListener\(["']resize["']/);

console.log("✅ VOCAB German v3 asset, template, and runtime contract passes");
