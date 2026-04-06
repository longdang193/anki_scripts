import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

async function loadSeparatorsModule() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'separators-test-'));
  const srcDir = path.resolve('src');

  fs.copyFileSync(path.join(srcDir, 'separators.js'), path.join(tempDir, 'separators.js'));
  fs.copyFileSync(path.join(srcDir, 'domUtils.js'), path.join(tempDir, '_domUtils.js'));

  const moduleUrl = pathToFileURL(path.join(tempDir, 'separators.js')).href;
  return import(moduleUrl);
}

async function run() {
  const {
    applySeparators,
    replaceBreakRunsWithSeparators
  } = await loadSeparatorsModule();

  const container = {
    innerHTML: 'first<br>   <br>second<br><br>third',
    dataset: {}
  };

  global.document = {
    querySelectorAll(selector) {
      if (selector === '[data-separators]') {
        return [container];
      }
      return [];
    }
  };

  applySeparators();

  assert.strictEqual(
    container.innerHTML,
    'first<div class="gv-separator-item"></div>second<div class="gv-separator-item"></div>third',
    'Consecutive <br> runs should collapse to a single separator line'
  );

  assert.strictEqual(
    container.dataset.processedSeparators,
    'true',
    'Container should be marked as processed after separator conversion'
  );

  console.log('✅ Collapses consecutive <br> runs into one separator');

  const normalizedHtml = replaceBreakRunsWithSeparators(
    'die Bewerbung = application<br>' +
      'beantragen = to apply for<br>' +
      'anmelden = to register, sign up<br>' +
      'der Lebenslauf = resume, CV<br>test<br>test<br><br>test<br>aaaa',
    'gv-separator-item'
  );

  const separatorCount = (normalizedHtml.match(/class="gv-separator-item"/g) || []).length;
  assert.strictEqual(
    separatorCount,
    7,
    'Each contiguous <br> run should become exactly one separator'
  );
  assert.ok(
    normalizedHtml.includes('test<div class="gv-separator-item"></div>aaaa'),
    'A separator before trailing text must remain visible and must not be treated as hidden'
  );
  assert.ok(
    !normalizedHtml.includes('gv-separator-item gv-separator-item--trailing"></div>aaaa'),
    'Separators followed by text must not be marked as trailing'
  );

  const trailingHtml = replaceBreakRunsWithSeparators(
    'alpha<br>beta<br>',
    'gv-separator-item'
  );
  assert.ok(
    trailingHtml.endsWith('<div class="gv-separator-item gv-separator-item--trailing"></div>'),
    'A separator at the true end of content should be marked as trailing'
  );

  console.log('✅ Normalizes repeated <br> runs in HTML without hiding separators before text');

  const normalizedHtmlWithNewlines = replaceBreakRunsWithSeparators(
    'test<br>\r\n<br>aaaa',
    'gv-separator-item'
  );
  assert.strictEqual(
    normalizedHtmlWithNewlines,
    'test<div class="gv-separator-item"></div>aaaa',
    'Whitespace around repeated <br> tags must not survive as visible gaps'
  );

  console.log('✅ Removes CRLF whitespace around collapsed break runs');

  const normalizedHtmlWithEmptyBlock = replaceBreakRunsWithSeparators(
    'test<br>test<br><div><br></div>test<br>aaaa',
    'gv-separator-item'
  );
  const emptyBlockSeparatorCount = (normalizedHtmlWithEmptyBlock.match(/class="gv-separator-item"/g) || []).length;
  assert.strictEqual(
    emptyBlockSeparatorCount,
    3,
    'An empty block between lines should collapse into the surrounding separator run'
  );
  assert.ok(
    normalizedHtmlWithEmptyBlock.includes('test<div class="gv-separator-item"></div>test<div class="gv-separator-item"></div>aaaa'),
    'Empty block wrappers from editable HTML must not create an extra blank separator line'
  );

  console.log('✅ Collapses empty editable blocks into surrounding separator runs');
}

run();
