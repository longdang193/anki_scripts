import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

for (const template of ["note_types/listening_2/1-front.html", "note_types/listening_2/2-back.html"]) {
  const content = read(template);
  assert.equal(
    (content.match(/href="_ls2_card-base\.css"/g) || []).length,
    1,
    `${template} must load _ls2_card-base.css exactly once`
  );
  assert.equal(
    (content.match(/href="_ls2_card-components\.css"/g) || []).length,
    1,
    `${template} must load _ls2_card-components.css exactly once`
  );
}

const germanListening = read("note_types/german_vocab/german_vocab_card_5_01_front.html");
assert.match(germanListening, /<div id="toHideData"[^>]*>[\s\S]*\{\{hide_1\}\}[\s\S]*<\/div>/,
  "German listening hide_1 must be owned by toHideData");
assert.doesNotMatch(germanListening, /id="gv-data-cache"[^>]*>[\s\S]*\{\{hide_1\}\}/,
  "German listening hide_1 must not be duplicated in gv-data-cache");

const hintReveal = read("src/hintReveal.js");
assert.match(hintReveal, /document\.querySelector\("#toHideData"\)/,
  "hint reveal must read the canonical listening hide_1 owner");

const germanSpeakingFront = read("note_types/german_vocab/german_vocab_speaking_01_front.html");
const speakingScript = germanSpeakingFront
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replace(/^\s*import .*;\s*$/gm, "");
const speakingWindow = new EventTarget();
let resizeCalls = 0, hintInits = 0;
const legacyResize = () => { resizeCalls++; };
speakingWindow.addEventListener("resize", legacyResize);
speakingWindow.__gvSpeakingResizeCleanup = () => speakingWindow.removeEventListener("resize", legacyResize);
const initializeSpeaking = () => vm.runInNewContext(speakingScript, {
  window: speakingWindow, document: { getElementById() { return {}; } },
  wrapPronunciations() {}, initHintReveal() { hintInits++; }, initAudioReplay() {},
});
// The same Anki reviewer can hot-reload the old front into the new one.
speakingWindow.dispatchEvent(new Event("resize"));
assert.equal(resizeCalls, 1, "legacy listener was active before switching templates");
initializeSpeaking();
speakingWindow.dispatchEvent(new Event("resize"));
assert.equal(resizeCalls, 1, "switching templates detaches the previous resize callback");
assert.ok(!Object.hasOwn(speakingWindow, "__gvSpeakingResizeCleanup"), "new front leaves no cleanup closure");
// Recover when an intermediate template assigned a closure with a missing
// reference, then render again without reinstalling a handler.
speakingWindow.__gvSpeakingResizeCleanup = () => { throw new ReferenceError("positionHintButtonForMobile is not defined"); };
initializeSpeaking();
assert.ok(!Object.hasOwn(speakingWindow, "__gvSpeakingResizeCleanup"));
initializeSpeaking();
speakingWindow.dispatchEvent(new Event("resize"));
assert.equal(resizeCalls, 1);
assert.equal(hintInits, 3, "stale cleanup must not prevent the front initialization");

const germanSpeakingBack = read("note_types/german_vocab/german_vocab_speaking_02_back.html");
assert.match(germanSpeakingBack, /\{\{#de_1_speaking\}\}/,
  "German speaking back must be enabled by the speaking field");
assert.doesNotMatch(germanSpeakingBack, /\{\{#de_1_wave\}\}/,
  "German speaking back must not be gated by the listening wave field");
assert.match(germanSpeakingBack, /wave:\s*"\{\{de_1_speaking\}\}"/,
  "German speaking back must play the speaking recording");

for (const index of [1, 2, 3, 4, 5]) {
  for (const suffix of ["front", "back", "front_reversed", "back_reversed"]) {
    const relativePath = `note_types/speaking_a2/ex_${index}_${suffix}.html`;
    assert.ok(fs.existsSync(path.join(rootDir, relativePath)), `${relativePath} must exist`);
    assert.match(read(relativePath), new RegExp(`name: ex_${index}_${suffix}`),
      `${relativePath} must retain generated metadata ownership`);
  }
  const reversed = read(`note_types/speaking_a2/ex_${index}_front_reversed.html`);
  assert.match(reversed, new RegExp(`id="en-container"[\\s\\S]*\\{\\{edit:en_${index}\\}\\}`),
    `reversed speaking template ${index} must render its English expression in en-container`);
  assert.match(reversed, /const enContainer = document\.getElementById\("en-container"\)/,
    `reversed speaking template ${index} must initialize the English container`);
  assert.match(reversed, /const selectors = \["#en-container"\]/,
    `reversed speaking template ${index} must reveal the English container`);
  assert.doesNotMatch(reversed, /deContainer|#de-container/,
    `reversed speaking template ${index} must not retain forward-side reveal references`);

  const calls = [];
  const nodes = {
    "en-container": {
      dataset: {},
      textContent: "English expression",
      addEventListener() {},
    },
    toHideData: { textContent: "" },
    "hint-button": { disabled: false, click() {}, style: {} },
  };
  const context = {
    console,
    document: {
      readyState: "loading",
      getElementById(id) { return nodes[id] || null; },
      addEventListener() {},
    },
    window: {
      matchMedia() { return { matches: false }; },
      addEventListener() {},
    },
    Node: { TEXT_NODE: 3 },
    initPhraseHiding(options) { calls.push(["phrase", options]); },
    initWordByWordBlur(options) { calls.push(["word", options]); },
    wrapPronunciations(...args) { calls.push(["pronunciation", args]); },
  };
  context.globalThis = context;
  const script = reversed
    .match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^\s*import .*;\s*$/gm, "") +
    "\nglobalThis.__initializeAll = initializeAll;";
  vm.runInNewContext(script, context);
  await context.__initializeAll();
  assert.equal(calls[0][0], "phrase", `reversed speaking template ${index} must initialize phrase hiding`);
  assert.equal(calls[0][1].expressionSelector, "#en-container",
    `reversed speaking template ${index} must pass en-container to phrase hiding`);
  assert.equal(calls[1][1].container, "#en-container",
    `reversed speaking template ${index} must pass en-container to word blur`);
  assert.deepEqual(calls[2][1], ["#en-container", false],
    `reversed speaking template ${index} must wrap pronunciations on en-container`);
  await context.__initializeAll();
  assert.equal(calls.length, 3, "ready and onShown must not render the same question twice");
}

const germanVocab = read("note_types/german_vocab/german_vocab_card_1_01_front.html");
assert.match(germanVocab, /id="gv-data-cache"[^>]*class="gv-hidden"/,
  "German vocabulary data cache must use the canonical hidden class");

console.log("Template ownership contract tests passed");
