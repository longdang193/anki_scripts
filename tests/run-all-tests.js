/**
 * @meta
 * name: run-all-tests
 * type: test
 * domain: testing
 * responsibility:
 *   - Run all test suites and report results
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testsDir = path.resolve(__dirname);

const tests = [
  'test-import-paths.js',
  'test-deployment-config.js',
  'test-cloze-anything-block-content.js',
  'test-cloze-anything-marker-alias.js',
  'test-cloze-anything-profile.js',
  'test-cloze-anything-input.js',
  'test-tf-cloze-runtime-contract.js',
  'test-audio-autoplay-contract.js',
  'test-audio-replay-template-imports.js',
  'test-tf-obsidian-audio-contract.js',
  'test-tf-obsidian-mobile-answer-anchor.js',
  'test-context-highlighter-contract.js',
  'test-pronunciation-tooltips-contract.js',
  'test-module-exports.js',
  'test-separators-contract.js',
  'test-shared-script-exports.js',
  'test-mermaid-renderer-contract.js',
  'test-tf-obsidian-mermaid-ownership.js',
  'test-tf-sideq-mermaid-contract.js',
  'test-mermaid-renderer-runtime.js',
  'test-matching-auto-mount-contract.js',
  'test-tf-obsidian-link-contract.js',
  'test-wavesurfer-player-contract.js',
  'test-wavesurfer-waveform-source-contract.js',
  'test-wavesurfer-demand-load-contract.js',
  'test-wavesurfer-timestamp-contract.js',
  'test-wavesurfer-mobile-contract.js',
  'test-wavesurfer-lifecycle-contract.js',
  'test-wavesurfer-reinit-contract.js',
  'test-wavesurfer-first-render-contract.js',
  'test-german-vocab-word-wave-contract.js',
  'test-german-vocab-audio-contract.js',
  'test-german-vocab-note-links-contract.js',
  'test-front-hint-shortcuts.js',
  'test-hint-reveal-keyboard-contract.js',
  'test-shared-lifecycle-contract.js',
  'test-german-vocab-listening-gate-contract.js',
  'test-wavesurfer-active-dom-contract.js',
  'test-template-ownership-contract.js'
];

console.log('🧪 Running All Tests\n');
console.log('='.repeat(60));
console.log('');

let passed = 0;
let failed = 0;

async function runTest(testFile) {
  return new Promise((resolve) => {
    const testPath = path.join(testsDir, testFile);
    console.log(`\n📋 Running ${testFile}...\n`);
    
    const proc = spawn(process.execPath, [testPath], {
      stdio: 'inherit',
      windowsHide: true
    });
    
    proc.on('close', (code) => {
      if (code === 0) {
        passed++;
        resolve(true);
      } else {
        failed++;
        resolve(false);
      }
    });
    
    proc.on('error', (err) => {
      console.error(`Error running ${testFile}:`, err);
      failed++;
      resolve(false);
    });
  });
}

async function runAllTests() {
  for (const test of tests) {
    await runTest(test);
  }

  await new Promise((resolve) => {
    console.log('\n📋 Running Python unittest discovery...\n');
    const proc = spawn(process.env.PYTHON || 'python', [
      '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py'
    ], { stdio: 'inherit', windowsHide: true });
    proc.on('close', (code) => {
      if (code === 0) passed++;
      else failed++;
      resolve();
    });
    proc.on('error', (err) => {
      console.error('Error running Python unittest discovery:', err);
      failed++;
      resolve();
    });
  });
  
  console.log('\n' + '='.repeat(60));
  console.log('\n📊 Final Results:');
  console.log(`   ✅ Passed: ${passed}`);
  console.log(`   ❌ Failed: ${failed}`);
  console.log(`   📝 Total:  ${tests.length + 1}\n`);
  
  if (failed > 0) {
    console.log('❌ Some tests FAILED\n');
    process.exit(1);
  } else {
    console.log('✅ All tests PASSED\n');
    process.exit(0);
  }
}

runAllTests();







