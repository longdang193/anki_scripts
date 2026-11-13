import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tfDir = path.join(rootDir, 'note_types', 'TF');
const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'tools', 'note-type-config.json'), 'utf8'));
const templates = fs.readdirSync(tfDir)
  .filter(file => file.endsWith('.html'))
  .filter(file => fs.readFileSync(path.join(tfDir, file), 'utf8').includes('id="cloze"'));

for (const template of templates) {
  const source = fs.readFileSync(path.join(tfDir, template), 'utf8');
  assert.doesNotMatch(source, /_cloze_anything_0\.4\.js/, `${template} must not use legacy ClozeAnything 0.4`);
  assert.match(source, /_cloze_anything_0\.5\.js/, `${template} must use canonical ClozeAnything 0.5`);
  assert.match(source, /data-cloze-profile="tf"/, `${template} must declare the TF profile`);

  if (template.endsWith('_02_back.html')) {
    assert.match(source, /_tfAnswerColor\.js/, `${template} must use the shared TF answer-coloring script`);
    const clozeBody = source.match(/<div id="cloze"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '';
    assert.doesNotMatch(clozeBody, /tf-match-back|tf-items-solution-raw|tf-answer-block|boolContainer|audiomoney|_matching_/,
      `${template} must keep TF-owned UI outside the ClozeAnything replacement boundary`);
    assert.doesNotMatch(source, /<style>[\s\S]*?\.hidden\s*\{\s*display:\s*none;/,
      `${template} must use shared TF hidden-state CSS`);
  }
}

const tfConfig = config.note_types.tf_obsidian_v2;
const reversedBacks = tfConfig.templates
  .filter(({ template_name }) => template_name.startsWith('TF-reversed'))
  .map(({ back_template }) => back_template);
assert.deepEqual(
  [...new Set(reversedBacks)],
  ['TF_reversed_clozeanything1_02_back.html'],
  'reversed TF backs must have one configured source path'
);

console.log('TF ClozeAnything runtime contract tests passed');
