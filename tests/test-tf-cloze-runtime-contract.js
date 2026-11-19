import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tfDir = path.join(rootDir, 'note_types', 'TF');
const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'tools', 'note-type-config.json'), 'utf8'));
const waveDivider = '<hr style="border: none; height: 1px; background-color: #777; margin: 10px 0;">';
for (const template of fs.readdirSync(tfDir).filter(file => file.endsWith('.html'))) {
  const source = fs.readFileSync(path.join(tfDir, template), 'utf8');
  if (source.includes('{{#wave}}')) {
    assert.equal(source.includes(waveDivider), false,
      `${template} must not render a divider above the waveform`);
  }
}
const templates = fs.readdirSync(tfDir)
  .filter(file => file.endsWith('.html'))
  .filter(file => fs.readFileSync(path.join(tfDir, file), 'utf8').includes('id="cloze"'));
const answerInsideCloze = new Map([
  ['TF_clozeanything1_02_back.html', 'A'],
  ['TF_clozeanything2_02_back.html', 'A'],
  ['TF_clozeanything3_02_back.html', 'A'],
  ['TF_reversed_clozeanything1_02_back.html', 'A'],
  ['TF_reversed_clozeanything2_02_back.html', 'A'],
  ['TF_reversed_clozeanything3_02_back.html', 'A'],
  ['TF_sideQ_clozeanything2_02_back.html', 'side_A'],
  ['TF_sideQ_clozeanything3_02_back.html', 'side_A'],
]);
const answerOnlyClozeTemplates = new Map([
  ['TF_clozeanything2_02_back.html', 'A'],
  ['TF_clozeanything3_02_back.html', 'A'],
  ['TF_sideQ_clozeanything2_02_back.html', 'side_A'],
  ['TF_sideQ_clozeanything3_02_back.html', 'side_A'],
]);
const frontWithoutAnswerTemplates = new Set([
  'TF_clozeanything1_01_front.html',
  'TF_clozeanything2_01_front.html',
  'TF_clozeanything3_01_front.html',
  'TF_sideQ_clozeanything2_01_front.html',
  'TF_sideQ_clozeanything3_01_front.html',
]);
const questionInsideCloze = new Map([
  ['TF_clozeanything1_01_front.html', 'Q'],
  ['TF_clozeanything2_01_front.html', 'Q_cloze2'],
  ['TF_clozeanything3_01_front.html', 'Q_cloze3'],
]);
const inputBackTemplates = new Set([
  'TF_clozeanything1_02_back.html',
  'TF_reversed_clozeanything1_02_back.html',
]);
const reversedSharedClozeTemplates = new Set([
  'TF_reversed_clozeanything1_01_front.html',
  'TF_reversed_clozeanything2_01_front.html',
  'TF_reversed_clozeanything3_01_front.html',
  'TF_reversed_clozeanything4_01_front.html',
  'TF_reversed_clozeanything5_01_front.html',
  'TF_reversed_clozeanything1_02_back.html',
]);

for (const template of templates) {
  const source = fs.readFileSync(path.join(tfDir, template), 'utf8');
  const clozeBody = source.match(/<div id="cloze"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '';
  assert.doesNotMatch(source, /_cloze_anything_0\.4\.js/, `${template} must not use legacy ClozeAnything 0.4`);
  assert.match(source, /_cloze_anything_0\.5\.js/, `${template} must use canonical ClozeAnything 0.5`);
  assert.match(source, /data-cloze-profile="tf"/, `${template} must declare the TF profile`);

  if (inputBackTemplates.has(template)) {
    assert.match(source, /data-cloze-input="true"/,
      `${template} must keep input mode enabled through answer rendering`);
    assert.match(source, /data-cloze-input-id="\{\{nodeid\}\}"/,
      `${template} must reuse the note identity for input state`);
  }

  if (reversedSharedClozeTemplates.has(template)) {
    assert.match(clozeBody, /\{\{edit:Q\}\}/,
      `${template} must keep the question inside the shared ClozeAnything boundary`);
    assert.match(clozeBody, /\{\{edit:A\}\}/,
      `${template} must keep the answer inside the shared ClozeAnything boundary`);
  }

  if (template.endsWith('_02_back.html')) {
    assert.match(source, /_tfAnswerColor\.js/, `${template} must use the shared TF answer-coloring script`);
    const answerField = answerInsideCloze.get(template);
    if (answerField) {
      assert.match(clozeBody, new RegExp(`\\{\\{edit:${answerField}\\}\\}`),
        `${template} must keep ${answerField} inside the ClozeAnything replacement boundary`);
    } else {
      assert.doesNotMatch(clozeBody, /tf-match-back|tf-items-solution-raw|tf-answer-block|boolContainer|audiomoney|_matching_/,
        `${template} must keep TF-owned UI outside the ClozeAnything replacement boundary`);
    }
    assert.doesNotMatch(source, /<style>[\s\S]*?\.hidden\s*\{\s*display:\s*none;/,
      `${template} must use shared TF hidden-state CSS`);
  }

  const answerField = answerOnlyClozeTemplates.get(template);
  if (answerField) {
    assert.match(clozeBody, new RegExp(`\\{\\{edit:${answerField}\\}\\}`),
      `${template} must keep ${answerField} inside the ClozeAnything boundary`);
    assert.doesNotMatch(clozeBody, /\{\{edit:Q\}\}|\{\{edit:Q_cloze[23]\}\}|\{\{edit:side_Q[^}]*\}\}/,
      `${template} must keep question fields outside the answer-only ClozeAnything boundary`);
  }

  if (frontWithoutAnswerTemplates.has(template)) {
    assert.doesNotMatch(source, /\{\{edit:A\}\}|\{\{edit:side_A\}\}/,
      `${template} must not render an answer on the front`);
    const questionField = questionInsideCloze.get(template);
    if (questionField) {
      assert.match(clozeBody, new RegExp(`\\{\\{edit:${questionField}\\}\\}`),
        `${template} must process ${questionField} inside the ClozeAnything boundary`);
    }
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
