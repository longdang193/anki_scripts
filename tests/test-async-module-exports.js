import assert from 'assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';
import { extractExports } from './test-module-exports.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const blurRevealPath = path.resolve(__dirname, '..', 'src', 'blurReveal.js');
const exportedNames = extractExports(blurRevealPath).map(exported => exported.name);

assert.ok(exportedNames.includes('initWordByWordBlur'));
assert.ok(exportedNames.includes('initPhraseHiding'));

console.log('✅ Async named exports are detected by the module export checker');
