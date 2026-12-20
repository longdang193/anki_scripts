import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SKIPPED_TEST_EXIT_CODE } from './run-child-process.js';

if (process.platform !== 'win32') {
  console.log('Skipped: Windows PowerShell deployment test.');
  process.exit(SKIPPED_TEST_EXIT_CODE);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'anki deploy [test]-'));
const media = path.join(fixture, 'media');
const tools = path.join(fixture, 'tools');
const configPath = path.join(tools, 'deploy-config.json');
const script = path.join(tools, 'deploy-media.ps1');
const config = {
  sharedScripts: { 'assets/shared.js': '_shared.js' },
  sharedScriptAliases: { 'assets/shared.js': ['_legacy.js'] },
  packages: {
    gv: { styles: { 'assets/gv.css': '_gv.css' } },
    wavesurfer: { scripts: { 'assets/wave.js': '_wave.js' } },
    optional: { scripts: { 'assets/missing.js': '_optional.js' } },
  },
  packageDependencies: { gv: ['wavesurfer'] },
};
const files = () => fs.readdirSync(media).sort();
const run = (selection, expectedStatus, output, entryPoint = script, extraEnv = {}) => {
  const result = spawnSync(
    'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', entryPoint, selection],
    { env: { ...process.env, ANKI_MEDIA_PATH: media, ...extraEnv }, cwd: os.tmpdir(), encoding: 'utf8', timeout: 30000 },
  );
  assert.ifError(result.error);
  assert.equal(result.status, expectedStatus, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, output);
};

try {
  for (const dir of [media, tools, path.join(fixture, 'assets')]) fs.mkdirSync(dir);
  fs.copyFileSync(path.join(root, 'tools', 'deploy-media.ps1'), script);
  fs.writeFileSync(configPath, JSON.stringify(config));
  for (const asset of ['shared.js', 'wave.js', 'gv.css']) {
    fs.writeFileSync(path.join(fixture, 'assets', asset), 'same');
  }

  run('typo', 1, /Unknown deployment package/);
  assert.deepEqual(files(), []);
  run('all', 1, /missing source file/);
  assert.deepEqual(files(), []);
  const destDir = path.join(media, '_wave.js');
  fs.mkdirSync(destDir);
  run('gv', 1, /destination is a directory/);
  assert.deepEqual(files(), ['_wave.js']);
  fs.rmdirSync(destDir);

  run('gv', 0, /4 updated, 0 unchanged/);
  assert.deepEqual(files(), ['_gv.css', '_legacy.js', '_shared.js', '_wave.js']);
  const target = path.join(media, '_shared.js');
  const stamp = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(target, stamp, stamp);
  run('gv', 0, /0 updated, 4 unchanged/);
  assert.equal(fs.statSync(target).mtimeMs, stamp.getTime());

  fs.writeFileSync(target, 'diff');
  fs.utimesSync(target, stamp, stamp);
  run('gv', 0, /1 updated, 3 unchanged/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'same');
  assert.deepEqual(files(), ['_gv.css', '_legacy.js', '_shared.js', '_wave.js']);

  // Keep the last destination readable for content comparison, but deny
  // replacement. Earlier in the plan an existing file changes and a new
  // alias is published, so both rollback paths are exercised.
  const wave = path.join(media, '_wave.js');
  const lockDeploy = path.join(tools, 'locked-deploy.ps1');
  fs.writeFileSync(lockDeploy, [
    "$lock = [IO.File]::Open($env:ANKI_TEST_LOCK, 'Open', 'Read', 'Read')",
    '$ErrorActionPreference = "Stop"',
    'try { & $env:ANKI_TEST_DEPLOY gv } catch { [Console]::Error.WriteLine($_.ToString()); exit 1 } finally { $lock.Dispose() }',
  ].join('\n'));
  fs.unlinkSync(path.join(media, '_legacy.js'));
  fs.writeFileSync(path.join(fixture, 'assets', 'shared.js'), 'next');
  fs.writeFileSync(path.join(fixture, 'assets', 'wave.js'), 'next');
  run('gv', 1, /Replace/i, lockDeploy, { ANKI_TEST_LOCK: wave, ANKI_TEST_DEPLOY: script });
  assert.equal(fs.readFileSync(target, 'utf8'), 'same');
  assert.equal(fs.readFileSync(wave, 'utf8'), 'same');
  assert.deepEqual(files(), ['_gv.css', '_shared.js', '_wave.js']);
  run('gv', 0, /3 updated, 1 unchanged/);
  assert.deepEqual(files(), ['_gv.css', '_legacy.js', '_shared.js', '_wave.js']);
  assert.equal(fs.readFileSync(target, 'utf8'), 'next');

  config.packages.gv.styles['assets/gv.css'] = '_SHARED.js';
  fs.writeFileSync(configPath, JSON.stringify(config));
  run('gv', 1, /Conflicting deployment sources/i);
  assert.equal(fs.readFileSync(target, 'utf8'), 'next');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}
console.log('PowerShell deployment integration passed.');
