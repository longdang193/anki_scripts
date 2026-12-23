import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { SKIPPED_TEST_EXIT_CODE, runChildProcess } from "./run-child-process.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function terminateIfAlive(pid) {
  if (!Number.isInteger(pid) || !isProcessAlive(pid)) return;
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(pid), "/t", "/f"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch {}
    return;
  }
  try { process.kill(pid, "SIGKILL"); } catch {}
}

const timeoutResult = await runChildProcess({
  command: process.execPath,
  args: ["-e", "setTimeout(() => {}, 1000)"],
  label: "timeout fixture",
  timeoutMs: 50,
  stdio: "ignore",
});
assert.equal(timeoutResult.ok, false);
assert.equal(timeoutResult.reason, "timeout");
assert.equal(timeoutResult.terminated, true);
assert.equal(isProcessAlive(timeoutResult.pid), false);

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "anki-runner-contract-"));
const pidFile = path.join(tempDir, "grandchild.pid");
const childScript = [
  "const fs = require('node:fs');",
  "const { spawn } = require('node:child_process');",
  "const pidFile = process.argv[1];",
  "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });",
  "fs.writeFileSync(pidFile, String(child.pid));",
  "setInterval(() => {}, 1000);",
].join("");
let grandchildPid = null;
try {
  const treeTimeoutResult = await runChildProcess({
    command: process.execPath,
    args: ["-e", childScript, pidFile],
    label: "process-tree timeout fixture",
    timeoutMs: 250,
    stdio: "ignore",
  });
  grandchildPid = Number(fs.readFileSync(pidFile, "utf8"));
  assert.equal(treeTimeoutResult.ok, false);
  assert.equal(treeTimeoutResult.reason, "timeout");
  assert.equal(treeTimeoutResult.terminated, true);
  assert.equal(isProcessAlive(treeTimeoutResult.pid), false);
  assert.equal(isProcessAlive(grandchildPid), false);
} finally {
  terminateIfAlive(grandchildPid);
  fs.rmSync(tempDir, { recursive: true, force: true });
}

if (process.platform !== "win32") {
  const exitedParentPidFile = path.join(os.tmpdir(), `anki-runner-exited-parent-${process.pid}.pid`);
  const exitedParentScript = [
    "const fs = require('node:fs');",
    "const { spawn } = require('node:child_process');",
    "const pidFile = process.argv[1];",
    "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });",
    "fs.writeFileSync(pidFile, String(child.pid));",
    "process.exit(0);",
  ].join("");
  let exitedGrandchildPid = null;
  try {
    const exitedParentResult = await runChildProcess({
      command: process.execPath,
      args: ["-e", exitedParentScript, exitedParentPidFile],
      timeoutMs: 250,
      stdio: ["ignore", "pipe", "pipe"],
    });
    exitedGrandchildPid = Number(fs.readFileSync(exitedParentPidFile, "utf8"));
    assert.equal(exitedParentResult.ok, false);
    assert.equal(exitedParentResult.reason, "timeout");
    assert.equal(exitedParentResult.terminated, true);
    assert.equal(isProcessAlive(exitedGrandchildPid), false);
  } finally {
    terminateIfAlive(exitedGrandchildPid);
    fs.rmSync(exitedParentPidFile, { force: true });
  }
}

const runnerSource = fs.readFileSync(path.join(rootDir, "tests", "run-all-tests.js"), "utf8");
assert.match(runnerSource, /const rootDir = path\.resolve\(__dirname, ['"]\.\.['"]\);/);
assert.match(runnerSource, /cwd: rootDir/);

// Exercise the real aggregate runner from an unrelated directory with small
// sentinel suites. Recursing into the entire repository merely to check cwd
// doubled the test workload and imposed a brittle two-minute ceiling.
const unrelatedDir = fs.mkdtempSync(path.join(os.tmpdir(), "anki-runner-cwd-"));
const skipFixture = fs.mkdtempSync(path.join(os.tmpdir(), "anki-runner-skip-"));
try {
  const fixtures = path.join(skipFixture, "tests");
  fs.mkdirSync(fixtures);
  fs.writeFileSync(path.join(skipFixture, "package.json"), '{"type":"module"}');
  for (const file of ["run-all-tests.js", "run-child-process.js"]) {
    fs.copyFileSync(path.join(rootDir, "tests", file), path.join(fixtures, file));
  }
  fs.writeFileSync(path.join(fixtures, "test-optional.js"), "process.exit(" + SKIPPED_TEST_EXIT_CODE + ");");
  fs.writeFileSync(path.join(fixtures, "test-cwd.js"), [
    'import assert from "node:assert/strict";',
    'import path from "node:path";',
    'import { fileURLToPath } from "node:url";',
    'assert.equal(process.cwd(), path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));',
  ].join("\n"));
  fs.writeFileSync(path.join(fixtures, "test_smoke.py"), [
    "import pathlib, unittest",
    "class Smoke(unittest.TestCase):",
    "    def test_runs(self): self.assertEqual(pathlib.Path.cwd(), pathlib.Path(__file__).resolve().parent.parent)",
  ].join("\n"));
  const output = execFileSync(process.execPath, [path.join(fixtures, "run-all-tests.js")], {
    cwd: unrelatedDir,
    encoding: "utf8",
    timeout: 10000,
  });
  assert.match(output, /Passed: 2/); // Both JS and Python cwd checks passed.
  assert.match(output, /Failed: 0/);
  assert.match(output, /Skipped: 1/);
  assert.match(output, /Total:\s+3/);
} finally {
  fs.rmSync(skipFixture, { recursive: true, force: true });
  fs.rmSync(unrelatedDir, { recursive: true, force: true });
}

const spawnResult = await runChildProcess({
  command: "anki-scripts-command-that-does-not-exist",
  label: "spawn fixture",
  timeoutMs: 1000,
  stdio: "ignore",
});
assert.equal(spawnResult.ok, false);
assert.equal(spawnResult.reason, "spawn_error");

console.log("Test runner child-process contract tests passed");
