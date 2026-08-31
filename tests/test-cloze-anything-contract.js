import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimePath = path.join(rootDir, 'packages', 'cloze_anything', '_cloze_anything_0.5.js');

function loadApi() {
  const context = {
    console,
    document: { getElementById: () => null },
    window: {},
    globalThis: {},
  };
  context.globalThis = context.window;
  vm.runInNewContext(fs.readFileSync(runtimePath, 'utf8'), context, { filename: runtimePath });
  return context.window.ClozeAnything;
}

const api = loadApi();
assert.ok(api, 'runtime exposes testable ClozeAnything API');

const occurrences = api.parseClozeOccurrences(
  'Meistens |(c1::Romane|), besonders gern |(c1::Geschichten|), die |(c1::auf wahren Begebenheiten beruhen|).'
);
assert.equal(
  JSON.stringify(occurrences.map(({ number, text, index }) => ({ number, text, index }))),
  JSON.stringify([
    { number: 1, text: 'Romane', index: 0 },
    { number: 1, text: 'Geschichten', index: 1 },
    { number: 1, text: 'auf wahren Begebenheiten beruhen', index: 2 },
  ]),
  'same-number clozes preserve source order'
);

assert.equal(api.deriveRevealUnits(occurrences, 1, 'basic').length, 3, 'basic reveals occurrences separately');
assert.equal(api.deriveRevealUnits(occurrences, 1, 'speaking').length, 3, 'speaking keeps blur items separate');
assert.equal(api.deriveRevealUnits(occurrences, 1, 'tf').length, 1, 'true/false groups occurrences');
assert.equal(api.getProfile('missing').id, 'legacy', 'unknown profiles use legacy fallback');

assert.equal(JSON.stringify(api.advanceState({ phase: 'question', revealedIndex: 0 }, 3)), JSON.stringify({ phase: 'question', revealedIndex: 1 }));
assert.equal(JSON.stringify(api.advanceState({ phase: 'question', revealedIndex: 3 }, 3)), JSON.stringify({ phase: 'answer', revealedIndex: 3 }));
assert.equal(JSON.stringify(api.advanceState({ phase: 'answer', revealedIndex: 3 }, 3)), JSON.stringify({ phase: 'answer', revealedIndex: 3 }));

console.log('✅ Cloze Anything contract tests passed');
