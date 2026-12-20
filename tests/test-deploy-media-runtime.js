import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') {
  console.log('Skipped: Windows PowerShell deployment test.');
  process.exit(0);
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
const run = (selection, expectedStatus, output) => {
  const result = spawnSync(
    'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, selection],
    { env: { ...process.env, ANKI_MEDIA_PATH: media }, cwd: os.tmpdir(), encoding: 'utf8', timeout: 30000 },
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

  config.packages.gv.styles['assets/gv.css'] = '_SHARED.js';
  fs.writeFileSync(configPath, JSON.stringify(config));
  run('gv', 1, /Conflicting deployment sources/i);
  assert.equal(fs.readFileSync(target, 'utf8'), 'same');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}
console.log('PowerShell deployment integration passed.');

