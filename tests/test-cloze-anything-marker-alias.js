import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scriptPaths = [
  path.resolve(__dirname, '..', 'packages', 'cloze_anything', '_cloze_anything_0.4.js'),
  path.resolve(__dirname, '..', 'packages', 'cloze_anything', '_cloze_anything_blur_0.1.js'),
];

const modernWindow = {};
vm.runInNewContext(
  fs.readFileSync(path.resolve(__dirname, '..', 'packages', 'cloze_anything', '_cloze_anything_0.5.js'), 'utf8'),
  { window: modernWindow, document: undefined }
);
assert.equal(
  JSON.stringify(modernWindow.ClozeAnything.parseClozeOccurrences(
    '((c1::one\ntwo)) |(c2::three|) INSTARTc3::four::INEND INSTARTc4::fiveINEND'
  ).map(({ number, text }) => [number, text])),
  JSON.stringify([[1, 'one\ntwo'], [2, 'three'], [3, 'four'], [4, 'five']]),
  'ClozeAnything 0.5 must parse all supported marker forms'
);

function render(script, html, back) {
  const cloze = {
    innerHTML: html,
    getAttribute(name) {
      return name === 'data-card' ? 'Card 1' : null;
    },
    hasAttribute() {
      return false;
    },
    classList: {
      add() {}
    }
  };

  const document = {
    getElementById(id) {
      if (id === 'cloze') return cloze;
      if (id === 'back') return back ? {} : null;
      if (id === 'hint-button') return null;
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  vm.runInNewContext(script, {
    document,
    console: { warn() {}, log() {} },
    setTimeout() { return 0; },
    clearTimeout() {},
    requestAnimationFrame() {},
  });
  return cloze.innerHTML;
}

for (const scriptPath of scriptPaths) {
  const script = fs.readFileSync(scriptPath, 'utf8');
  const label = path.basename(scriptPath);
  for (const marker of ['INSTARTc1::Node::INEND', 'INSTARTc1::NodeINEND']) {
    const back = render(script, marker, true);
    assert.match(back, /<span class="current-cloze"[^>]*>Node<\/span>/, `${label} back alias`);

    const front = render(script, marker, false);
    assert.match(front, /current-cloze/, `${label} front alias`);
    assert.doesNotMatch(front, /INSTARTc1|INEND/, `${label} removes alias delimiters`);
  }
}

console.log('✅ ClozeAnything marker alias tests passed');
