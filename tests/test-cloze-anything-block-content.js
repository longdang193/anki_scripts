import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const scriptPath = path.resolve(__dirname, '..', 'packages', 'cloze_anything', '_cloze_anything_0.4.js');
const script = fs.readFileSync(scriptPath, 'utf8');

function renderBack(html) {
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
      if (id === 'back') return {};
      return null;
    }
  };

  vm.runInNewContext(script, { document });
  return cloze.innerHTML;
}

const blockContent = '🔴 A. |(c1::<p>Insertion sort must still inspect the data.</p><p>Its best-case time is O(n).</p>|)<p>🟢 B. On nearly sorted input, few shifts may be needed.</p>';
const renderedBlockContent = renderBack(blockContent);

assert.match(renderedBlockContent, /<div class="current-cloze"><p>Insertion sort must still inspect the data\.<\/p>/);
assert.doesNotMatch(renderedBlockContent, /<span class="current-cloze"><p>/);

const inlineContent = 'C. Its worst case is |(c1::<code>O(n²)</code>|), not O(log n).';
const renderedInlineContent = renderBack(inlineContent);

assert.match(renderedInlineContent, /<span class="current-cloze"><code>O\(n²\)<\/code><\/span>/);

console.log('✅ Cloze block-content wrapper regression test passed');
