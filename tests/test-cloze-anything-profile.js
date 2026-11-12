import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const runtime = fs.readFileSync('packages/cloze_anything/_cloze_anything_0.5.js', 'utf8');
const window = {};

vm.runInNewContext(runtime, {
  window,
  document: {
    getElementById() { return null; },
    addEventListener() {},
    removeEventListener() {}
  },
  console,
  setTimeout() { return 0; },
  clearTimeout() {},
  requestAnimationFrame() {}
});

const { ClozeAnything } = window;
const occurrences = ClozeAnything.parseClozeOccurrences(
  'The batch ((c1::100 rows)) because ((c1::97 rows)).'
);
const units = ClozeAnything.deriveRevealUnits(occurrences, 1, 'tf');

assert.equal(ClozeAnything.PROFILE_REGISTRY.tf.strategy, 'occurrence');
assert.equal(units.length, 2, 'TF progress must count each same-number occurrence');
assert.equal(
  JSON.stringify(units.map(unit => unit.occurrences.map(item => item.text))),
  JSON.stringify([['100 rows'], ['97 rows']]),
  'TF reveal units must preserve source order and reveal one occurrence at a time'
);

console.log('ClozeAnything TF occurrence profile tests passed');
