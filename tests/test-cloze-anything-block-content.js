import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scriptPath = path.resolve(__dirname, '..', 'packages', 'cloze_anything', '_cloze_anything_0.4.js');
const script = fs.readFileSync(scriptPath, 'utf8');

function renderCard(html, { back = false, attributes = {} } = {}) {
  const cloze = {
    innerHTML: html,
    getAttribute(name) {
      if (Object.hasOwn(attributes, name)) return attributes[name];
      return name === 'data-card' ? 'Card 1' : null;
    },
    hasAttribute(name) {
      return Object.hasOwn(attributes, name);
    },
    classList: {
      add() {}
    }
  };

  const document = {
    getElementById(id) {
      if (id === 'cloze') return cloze;
      if (id === 'back') return back ? {} : null;
      return null;
    }
  };

  vm.runInNewContext(script, { document, console: { warn() {} } });
  return cloze.innerHTML;
}

function renderBack(html, attributes = {}) {
  return renderCard(html, { back: true, attributes });
}

function renderFront(html, attributes = {}) {
  return renderCard(html, { attributes });
}

const blockContent = '🔴 A. |(c1::<p>Insertion sort must still inspect the data.</p><p>Its best-case time is O(n).</p>|)<p>🟢 B. On nearly sorted input, few shifts may be needed.</p>';
const renderedBlockContent = renderBack(blockContent);

assert.match(renderedBlockContent, /<div class="current-cloze"[^>]*><p>Insertion sort must still inspect the data\.<\/p>/);
assert.doesNotMatch(renderedBlockContent, /<span class="current-cloze"[^>]*><p>/);

const inlineContent = 'C. Its worst case is |(c1::<code>O(n²)</code>|), not O(log n).';
const renderedInlineContent = renderBack(inlineContent);

assert.match(renderedInlineContent, /<span class="current-cloze"[^>]*><code>O\(n²\)<\/code><\/span>/);

assert.doesNotThrow(
  () => renderBack('D. |(c1::keep `this`|).', { 'data-cloze-keep-regex': '[' }),
  "an invalid custom keep regex must fall back instead of aborting render"
);

const renderedAliasBack = renderBack('E. INSTARTc1::Node::INEND.');
assert.match(renderedAliasBack, /<span class="current-cloze"[^>]*>Node<\/span>/);

const renderedLegacyAliasBack = renderBack('E2. INSTARTc1::NodeINEND.');
assert.match(renderedLegacyAliasBack, /<span class="current-cloze"[^>]*>Node<\/span>/);

const renderedAliasFront = renderFront('F. INSTARTc1::Node::INEND.');
assert.match(renderedAliasFront, /<span class="current-cloze">\[\.\.\.\]<\/span>/);
assert.doesNotMatch(renderedAliasFront, /INSTARTc1|INEND/);

console.log('✅ Cloze block-content wrapper regression test passed');
