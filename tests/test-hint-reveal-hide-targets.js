import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

async function loadHintRevealModule() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hint-reveal-test-'));
  const srcDir = path.resolve('src');

  fs.copyFileSync(path.join(srcDir, 'hintReveal.js'), path.join(tempDir, 'hintReveal.js'));
  fs.copyFileSync(path.join(srcDir, 'blurReveal.js'), path.join(tempDir, '_blurReveal.js'));
  fs.copyFileSync(path.join(srcDir, 'domUtils.js'), path.join(tempDir, '_domUtils.js'));

  const moduleUrl = pathToFileURL(path.join(tempDir, 'hintReveal.js')).href;
  return import(moduleUrl);
}

function createMockRoot(values) {
  return {
    querySelector(selector) {
      if (!(selector in values)) {
        return null;
      }

      return {
        textContent: values[selector]
      };
    }
  };
}

function testReadHide1Fallback(readHideTargetValue) {
  const root = createMockRoot({
    '#toHideData': 'Ich kann den Bedarf an; vollständig decken'
  });

  const value = readHideTargetValue('hide_1', root);

  assert.strictEqual(
    value,
    'Ich kann den Bedarf an; vollständig decken',
    'hide_1 should be read from #toHideData when gv-data-cache is absent'
  );
}

function testPhraseTokenizationKeepsUnmatchedWordsVisible(buildHintRevealTokens) {
  const tokens = buildHintRevealTokens(
    'Ich kann den Bedarf an Materialien vollständig decken.',
    new Set(['ich kann den bedarf an', 'vollständig decken'])
  );

  const concealedTexts = tokens
    .filter((token) => token.shouldConceal)
    .map((token) => token.text);

  assert.deepStrictEqual(
    concealedTexts,
    ['Ich', 'kann', 'den', 'Bedarf', 'an', 'vollständig', 'decken.'],
    'Only words inside matched hide_1 phrases should be concealed'
  );

  const materialsToken = tokens.find((token) => token.text === 'Materialien');
  assert.ok(materialsToken, 'Expected Materialien token to be present');
  assert.strictEqual(
    materialsToken.shouldConceal,
    false,
    'Words outside matched hide_1 phrases must remain visible'
  );
}

function testTooltipPlaceholderStaysInline(buildHintRevealTokens) {
  const tokens = buildHintRevealTokens(
    'Materialien __HINT_TOOLTIP_0__ vollständig decken.',
    new Set(['vollständig decken'])
  );

  const tooltipToken = tokens.find((token) => token.text === '__HINT_TOOLTIP_0__');
  assert.ok(tooltipToken, 'Expected tooltip placeholder token to be present');
  assert.strictEqual(
    tooltipToken.isTooltip,
    true,
    'Tooltip placeholders must be identified explicitly so they can be restored inline'
  );
  assert.strictEqual(
    tooltipToken.shouldConceal,
    false,
    'Tooltip placeholders must never be concealed as regular text'
  );

  const orderedTokens = tokens
    .filter((token) => !token.isWhitespace)
    .map((token) => token.text);

  assert.deepStrictEqual(
    orderedTokens,
    ['Materialien', '__HINT_TOOLTIP_0__', 'vollständig', 'decken.'],
    'Tooltip placeholders must remain in the original inline order'
  );
}

function testTooltipPlaceholderWithAdjacentPunctuation(buildHintRevealTokens) {
  const tokens = buildHintRevealTokens(
    'Die war klar und präzise__HINT_TOOLTIP_0__.',
    new Set(['die'])
  );

  const tooltipToken = tokens.find((token) => token.text === '__HINT_TOOLTIP_0__');
  assert.ok(tooltipToken, 'Expected tooltip placeholder before punctuation');
  assert.strictEqual(
    tooltipToken.isTooltip,
    true,
    'Tooltip placeholders must remain identifiable beside punctuation'
  );
  assert.strictEqual(
    tooltipToken.shouldConceal,
    false,
    'Tooltip placeholders beside punctuation must never be concealed'
  );

  assert.deepStrictEqual(
    tokens.filter((token) => !token.isWhitespace).map((token) => token.text),
    ['Die', 'war', 'klar', 'und', 'präzise', '__HINT_TOOLTIP_0__', '.',]
  );
}

function testLongestHidePhraseWins(buildHintRevealTokens) {
  const tokens = buildHintRevealTokens(
    'Ich kann den Bedarf an Materialien decken.',
    new Set(['bedarf', 'bedarf an materialien'])
  );

  const concealedTexts = tokens
    .filter((token) => token.shouldConceal)
    .map((token) => token.text);

  assert.deepStrictEqual(
    concealedTexts,
    ['Bedarf', 'an', 'Materialien'],
    'Longer overlapping hide phrases should win so the full phrase stays concealed'
  );
}

async function run() {
  console.log('🧪 Testing hintReveal hide target handling\n');

  const {
    readHideTargetValue,
    buildHintRevealTokens
  } = await loadHintRevealModule();

  testReadHide1Fallback(readHideTargetValue);
  console.log('✅ Reads hide_1 from fallback field');

  testPhraseTokenizationKeepsUnmatchedWordsVisible(buildHintRevealTokens);
  console.log('✅ Conceals only tokens inside matched hide_1 phrases');

  testTooltipPlaceholderStaysInline(buildHintRevealTokens);
  console.log('✅ Keeps pronunciation tooltip placeholders inline');

  testTooltipPlaceholderWithAdjacentPunctuation(buildHintRevealTokens);
  console.log('✅ Keeps punctuation-adjacent tooltip placeholders inline');

  testLongestHidePhraseWins(buildHintRevealTokens);
  console.log('✅ Prefers the longest overlapping hide phrase');
}

run();
