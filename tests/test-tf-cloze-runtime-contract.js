import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tfDir = path.join(rootDir, 'note_types', 'TF');
const templates = fs.readdirSync(tfDir)
  .filter(file => file.endsWith('.html'))
  .filter(file => fs.readFileSync(path.join(tfDir, file), 'utf8').includes('id="cloze"'));

for (const template of templates) {
  const source = fs.readFileSync(path.join(tfDir, template), 'utf8');
  assert.doesNotMatch(source, /_cloze_anything_0\.4\.js/, `${template} must not use legacy ClozeAnything 0.4`);
  assert.match(source, /_cloze_anything_0\.5\.js/, `${template} must use canonical ClozeAnything 0.5`);
  assert.match(source, /data-cloze-profile="tf"/, `${template} must declare the TF profile`);
}

console.log('TF ClozeAnything runtime contract tests passed');
