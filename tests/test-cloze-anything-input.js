import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtime = fs.readFileSync(path.join(rootDir, 'packages', 'cloze_anything', '_cloze_anything_0.5.js'), 'utf8');
const window = {};
const context = { window, console };

vm.runInNewContext(runtime, context);

const {
  parseClozeOccurrences,
  renderInputQuestion,
  renderAnswer,
  renderPlainClozeText,
  sanitizeQuestionSource,
  sanitizeVisibleClozeMarkers,
  getInputStorageKey,
  normalizeInputIdentity,
  normalizeInputValues,
  getAnswerOccurrenceIndexes,
  readInputValues,
  writeInputValues,
  clearInputValues
} = window.ClozeAnything;

const source = [
  'A ((c1::one::hint))',
  'B |(c1::two|)',
  'C INSTARTc1::three::INEND',
  'D INSTARTc1::fourINEND',
  'E ((c2::other))'
].join(' ');
const occurrences = parseClozeOccurrences(source);
const inputHTML = renderInputQuestion(
  source,
  occurrences,
  1,
  { showBefore: 'all', showAfter: 'all' },
  { 0: 'typed one', 2: 'typed three' }
);

assert.equal(occurrences.length, 5, 'all supported marker forms must parse');
assert.equal(JSON.stringify(occurrences.map(({ number, text, hint, index }) => ({ number, text, hint, index }))), JSON.stringify([
    { number: 1, text: 'one', hint: 'hint', index: 0 },
    { number: 1, text: 'two', hint: '', index: 1 },
    { number: 1, text: 'three', hint: '', index: 2 },
    { number: 1, text: 'four', hint: '', index: 3 },
    { number: 2, text: 'other', hint: '', index: 4 }
  ]), 'marker parsing must preserve occurrence order and text');
assert.equal((inputHTML.match(/class="cloze-anything-input"/g) || []).length, 4,
  'input mode must render every active occurrence');
assert.match(inputHTML, /value="typed one"/);
assert.match(inputHTML, /placeholder="hint"/);
assert.doesNotMatch(inputHTML, /role="button"|cloze-anything-unit/,
  'input mode must not reuse reveal-button wrappers');

const reviewHTML = renderAnswer(source, 1, { 0: 'one', 2: 'wrong' });
assert.match(reviewHTML, /current-cloze">one<\/span>/);
assert.match(reviewHTML, /cloze-anything-input-answer--correct[^>]*aria-label="Correct answer 1: ✓ one"[^>]*>✓ one<\/span>/);
assert.match(reviewHTML, /current-cloze">three<\/span>/);
assert.match(reviewHTML, /cloze-anything-input-answer--incorrect[^>]*aria-label="Incorrect answer 3: wrong"[^>]*>wrong<\/span>/);
assert.doesNotMatch(reviewHTML, /cloze-anything-input-answer[^>]*style=/,
  'inline review answers must not carry geometry styles');
assert.doesNotMatch(reviewHTML, /<input/);
assert.doesNotMatch(reviewHTML, /Cloze answer|Expected:/);
assert.doesNotMatch(reviewHTML, /Expected: other/);
const formattedReviewHTML = renderAnswer('Cue INSTARTc1::<b>decision</b>::INEND', 1, { 0: 'decision' });
assert.match(formattedReviewHTML, /cloze-anything-input-answer--correct/,
  'answers must compare against visible text rather than inline HTML markup');
const blockReviewHTML = renderAnswer('Cue |(c1::<p>first line<\/p><p>second line<\/p>|)', 1, { 0: 'first line' });
assert.match(blockReviewHTML, /<div class="current-cloze"><p>first line<\/p><p>second line<\/p><\/div>/,
  'block cloze content must not be nested inside an inline wrapper');
assert.doesNotMatch(blockReviewHTML, /<span class="current-cloze"><p>/);
const longReviewHTML = renderAnswer('Cue INSTARTc1::answer::INEND', 1, { 0: 'a'.repeat(80) });
assert.match(longReviewHTML, />a{80}<\/span>/,
  'long answers must remain ordinary inline text');
const neutralReviewHTML = renderAnswer(source, 1, { 0: '' });
assert.doesNotMatch(neutralReviewHTML, /cloze-anything-input-answer/,
  'blank answers must not render an empty review field');

const reorderedAnswerHTML = renderAnswer(
  'Hidden INSTARTc2::unrelated::INEND shown INSTARTc1::visible answer::INEND extra INSTARTc1::not on front::INEND',
  1,
  { 0: 'typed answer' },
  [0]
);
assert.equal(
  (reorderedAnswerHTML.match(/<span class="cloze-anything-input-answer /g) || []).length,
  1,
  'answers must only render for clozes represented by front-side inputs'
);
assert.match(
  reorderedAnswerHTML,
  /current-cloze">visible answer<\/span><span class="cloze-anything-input-answer[^>]*>typed answer<\/span>/,
  'back-side clozes must use the front-side occurrence index even when other clozes precede them'
);

const ambiguousAnswerHTML = renderAnswer(
  'Extra INSTARTc1::not on front::INEND shown INSTARTc1::visible answer::INEND',
  1,
  { 0: 'typed answer' },
  getAnswerOccurrenceIndexes(
    'Front INSTARTc1::visible question::INEND',
    'Extra INSTARTc1::not on front::INEND shown INSTARTc1::visible answer::INEND',
    1
  )
);
assert.doesNotMatch(
  ambiguousAnswerHTML,
  /cloze-anything-input-answer/,
  'ambiguous same-number back clozes must not receive a typed answer'
);
assert.deepEqual(
  Array.from(getAnswerOccurrenceIndexes(
    'Front INSTARTc1::first::INEND INSTARTc1::second::INEND',
    'Back INSTARTc1::first::INEND INSTARTc1::second::INEND',
    1
  )),
  [0, 1],
  'same-number clozes use the documented field-order contract'
);

assert.equal(
  renderPlainClozeText('Cue INSTARTc1::decision::INEND and INSTARTc2::choice::INEND.'),
  'Cue decision and choice.',
  'visible question text must remove marker syntax for every cloze number'
);

const cueText = {
  nodeValue: 'Cue INSTARTc1::decision::INEND.',
  parentElement: { closest: () => null }
};
const mermaidText = {
  nodeValue: 'INSTARTc2::Entscheidung treffen::INEND',
  parentElement: { closest: () => ({}) }
};
const managedAnswerText = {
  nodeValue: 'INSTARTc1::answer::INEND',
  parentElement: { closest: selector => selector === '#cloze' ? {} : null }
};
const formattedStart = {
  nodeValue: 'Cue INSTARTc1::',
  parentElement: { closest: () => null }
};
const formattedAnswer = {
  nodeValue: 'bold answer',
  parentElement: { closest: () => null }
};
const formattedEnd = {
  nodeValue: '::INEND.',
  parentElement: { closest: () => null }
};
const visibleContent = { textNodes: [cueText, mermaidText, managedAnswerText, formattedStart, formattedAnswer, formattedEnd] };
context.document = {
  querySelectorAll(selector) {
    return selector === '.clozed-content' ? [visibleContent] : [];
  },
  createTreeWalker() {
    let index = -1;
    const nodes = visibleContent.textNodes;
    return {
      currentNode: null,
      nextNode() {
        index += 1;
        this.currentNode = nodes[index] || null;
        return this.currentNode;
      }
    };
  }
};
sanitizeQuestionSource({});
assert.equal(cueText.nodeValue, 'Cue decision.', 'back-side cue text must hide marker syntax');
assert.equal(mermaidText.nodeValue, 'INSTARTc2::Entscheidung treffen::INEND',
  'Mermaid source must remain raw for Mermaid normalization');
assert.equal(managedAnswerText.nodeValue, 'INSTARTc1::answer::INEND',
  'managed cloze answer content must remain available to ClozeAnything');
assert.equal(formattedStart.nodeValue, 'Cue ',
  'formatted cloze prefixes must be removed without flattening inline content');
assert.equal(formattedAnswer.nodeValue, 'bold answer',
  'formatted cloze answer text must remain intact');
assert.equal(formattedEnd.nodeValue, '.',
  'formatted cloze suffixes must be removed across text nodes');
cueText.nodeValue = 'Cue INSTARTc1::decision::INEND.';
sanitizeVisibleClozeMarkers();
assert.equal(cueText.nodeValue, 'Cue decision.',
  'all visible content containers must sanitize non-managed cloze text');
delete context.document;

const root = {
  getAttribute(name) {
    return {
      'data-cloze-input-id': 'node-123',
      'data-card': 'Card 1'
    }[name] || '';
  }
};
const key = getInputStorageKey(root);
assert.match(key, /^cloze-anything-input-v1:/);
assert.equal(key, getInputStorageKey(root),
  'front/back storage identity must not depend on markup formatting');
const fallbackRoot = {
  getAttribute(name) {
    return {
      'data-cloze-input-id': '',
      'data-card': 'TF_clozeanything1'
    }[name] || '';
  }
};
const fallbackKey = getInputStorageKey(fallbackRoot, '<div>Question source</div>');
assert.match(fallbackKey, /^cloze-anything-input-v1:/,
  'cards without nodeid must still receive a front/back storage key');
assert.equal(fallbackKey, getInputStorageKey(fallbackRoot, '<div>Question source</div>'));
assert.equal(
  normalizeInputIdentity('<p>Cue INSTARTc1::decision::INEND</p>'),
  'Cue INSTARTc1::decision::INEND',
  'fallback identities must ignore front/back markup wrappers'
);
assert.equal(
  getInputStorageKey(fallbackRoot, '<p>Cue INSTARTc1::decision::INEND</p>'),
  getInputStorageKey(fallbackRoot, 'Cue INSTARTc1::decision::INEND'),
  'front/back fallback identities must remain stable when only markup differs'
);
assert.equal(JSON.stringify(normalizeInputValues({ 0: 'ok', 1: 3, x: 'bad', 2: '' })), JSON.stringify({ 0: 'ok', 2: '' }));

const storageData = new Map();
let sessionWrites = 0;
window.sessionStorage = {
  getItem: key => storageData.get(key) || null,
  setItem: (key, value) => { sessionWrites += 1; storageData.set(key, value); },
  removeItem: key => storageData.delete(key)
};
window.localStorage = {
  getItem: key => storageData.get(key) || null,
  setItem: () => { throw new Error('secondary writes must not be required'); },
  removeItem: key => storageData.delete(key)
};
assert.equal(writeInputValues(key, { 0: 'saved', x: 'ignored' }), true);
assert.equal(sessionWrites, 1, 'input persistence must write only to the first usable storage backend');
assert.equal(JSON.stringify(readInputValues(key)), JSON.stringify({ 0: 'saved' }));
clearInputValues(key);
assert.deepEqual([...storageData.keys()], []);
delete window.localStorage;
window.sessionStorage = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
  removeItem() { throw new Error('blocked'); }
};
window.localStorage = {
  getItem: key => storageData.get(key) || null,
  setItem: (key, value) => storageData.set(key, value),
  removeItem: key => storageData.delete(key)
};
assert.deepEqual(JSON.parse(JSON.stringify(readInputValues(key))), {});
assert.equal(writeInputValues(key, { 0: 'fallback saved' }), true,
  'storage writes must fall back when the preferred store rejects writes');
assert.deepEqual(JSON.parse(JSON.stringify(readInputValues(key))), { 0: 'fallback saved' });
clearInputValues(key);
delete window.localStorage;

const mobileStorageData = new Map();
window.matchMedia = () => ({ matches: true });
window.localStorage = {
  getItem: key => mobileStorageData.get(key) || null,
  setItem: (key, value) => mobileStorageData.set(key, value),
  removeItem: key => mobileStorageData.delete(key)
};
assert.equal(writeInputValues(key, { 0: 'mobile saved' }), true,
  'mobile input state must use storage that survives the front/back document transition');
assert.deepEqual(JSON.parse(JSON.stringify(readInputValues(key))), { 0: 'mobile saved' });
clearInputValues(key);
assert.deepEqual([...mobileStorageData.keys()], []);
delete window.matchMedia;
delete window.localStorage;

const inputFrontTemplates = [
  'TF_clozeanything1_01_front.html',
  'TF_reversed_clozeanything1_01_front.html',
  'TF_reversed_clozeanything2_01_front.html',
  'TF_reversed_clozeanything3_01_front.html',
  'TF_reversed_clozeanything4_01_front.html',
  'TF_reversed_clozeanything5_01_front.html'
];
const inputTemplates = new Set([
  ...inputFrontTemplates,
  'TF_clozeanything1_02_back.html',
  'TF_reversed_clozeanything1_02_back.html'
]);
for (const template of inputFrontTemplates) {
  const sourceText = fs.readFileSync(path.join(rootDir, 'note_types', 'TF', template), 'utf8');
  assert.match(sourceText, /data-cloze-input="true"/,
    `${template} must enable ClozeAnything input mode`);
  assert.match(sourceText, /data-cloze-input-id="\{\{nodeid\}\}"/,
    `${template} must persist input state by note identity`);
}

const front = fs.readFileSync(path.join(rootDir, 'note_types', 'TF', 'TF_clozeanything1_01_front.html'), 'utf8');
const back = fs.readFileSync(path.join(rootDir, 'note_types', 'TF', 'TF_clozeanything1_02_back.html'), 'utf8');
assert.match(front, /data-cloze-input="true"/);
assert.match(front, /data-cloze-input-id="\{\{nodeid\}\}"/);
assert.doesNotMatch(back, /id="cloze-question">\{\{edit:Q\}\}<\/div>/,
  'the back must use one shared question node rather than a duplicate visible copy');
assert.match(back, /id="cloze-question-source">\{\{edit:Q\}\}<\/div>/,
  'the back question source must also provide the visible question display');
assert.doesNotMatch(back, /id="cloze-question-source" class="tf-matching-hidden">/,
  'the back question source must not be hidden because it is the answer-side question display');
assert.equal((back.match(/\{\{edit:Q\}\}/g) || []).length, 1,
  'the back must contain exactly one Q field reference');
assert.match(back, /data-cloze-input-source="#cloze-question-source"/);
assert.match(back, /data-cloze-input-review="#cloze-question-source"/);
assert.match(back, /\{\{#A\}\}\{\{edit:A\}\}\{\{\/A\}\}/);
assert.doesNotMatch(back, /\{\{#A\}\}\s*<div id="boolContainer"/,
  'the input runtime root must exist when A is empty');
assert.ok(back.indexOf('id="boolContainer"') < back.indexOf('id="cloze-input-review"'),
  'review UI must remain outside the TF answer-color container');

const tfDir = path.join(rootDir, 'note_types', 'TF');
for (const template of fs.readdirSync(tfDir).filter(file => file.endsWith('.html'))) {
  if (inputTemplates.has(template)) continue;
  const sourceText = fs.readFileSync(path.join(tfDir, template), 'utf8');
  assert.doesNotMatch(sourceText, /data-cloze-input="true"/,
    `${template} must remain outside the configured input templates`);
}

console.log('ClozeAnything inline input contract tests passed');
