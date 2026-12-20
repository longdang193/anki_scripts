/**
 * @meta
 * name: run-all-tests
 * type: test
 * domain: testing
 * responsibility:
 *   - Run all test suites and report results
 */

import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_CHILD_TIMEOUT_MS, SKIPPED_TEST_EXIT_CODE, runChildProcess } from './run-child-process.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testsDir = path.resolve(__dirname);
const rootDir = path.resolve(__dirname, '..');

const tests = fs.readdirSync(testsDir)
  .filter((file) => /^test-.*\.js$/.test(file))
  .sort();
const configuredTimeoutMs = Number(process.env.TEST_CHILD_TIMEOUT_MS);
const childTimeoutMs = Number.isFinite(configuredTimeoutMs) && configuredTimeoutMs > 0
  ? configuredTimeoutMs
  : DEFAULT_CHILD_TIMEOUT_MS;

console.log('🧪 Running All Tests\n');
console.log('='.repeat(60));
console.log('');

let passed = 0;
let failed = 0;
let skipped = 0;

async function runTest(testFile) {
  const testPath = path.join(testsDir, testFile);
  console.log(`\n📋 Running ${testFile}...\n`);
  const result = await runChildProcess({
    command: process.execPath,
    args: [testPath],
    label: testFile,
    timeoutMs: childTimeoutMs,
    cwd: rootDir,
  });
  if (result.reason === 'exit' && result.code === SKIPPED_TEST_EXIT_CODE) {
    skipped++;
    return;
  }
  if (!result.ok) {
    console.error(`Error running ${testFile}:`, result.reason, result.error || '');
  }
  if (result.ok) passed++;
  else failed++;
}

async function runAllTests() {
  for (const test of tests) {
    await runTest(test);
  }

  console.log('\n📋 Running Python unittest discovery...\n');
  const pythonResult = await runChildProcess({
    command: process.env.PYTHON || 'python',
    args: ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py'],
    label: 'Python unittest discovery',
    timeoutMs: childTimeoutMs,
    cwd: rootDir,
  });
  if (!pythonResult.ok) {
    console.error('Error running Python unittest discovery:', pythonResult.reason, pythonResult.error || '');
  }
  if (pythonResult.ok) passed++;
  else failed++;
  
  console.log('\n' + '='.repeat(60));
  console.log('\n📊 Final Results:');
  console.log(`   ✅ Passed: ${passed}`);
  console.log(`   ❌ Failed: ${failed}`);
  console.log("   Skipped: " + skipped);
  console.log(`   📝 Total:  ${tests.length + 1}\n`);
  
  if (failed > 0) {
    console.log('❌ Some tests FAILED\n');
    process.exit(1);
  } else {
    console.log('✅ All executed tests PASSED\n');
    process.exit(0);
  }
}

runAllTests();







