import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { runChildProcess } from "./run-child-process.js";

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

const runnerSource = fs.readFileSync(path.join(rootDir, "tests", "run-all-tests.js"), "utf8");
assert.match(runnerSource, /const rootDir = path\.resolve\(__dirname, ['"]\.\.['"]\);/);
assert.match(runnerSource, /cwd: rootDir/);

const previousCwd = process.cwd();
const unrelatedDir = fs.mkdtempSync(path.join(os.tmpdir(), "anki-runner-cwd-"));
try {
  process.chdir(unrelatedDir);
  const pythonResult = await runChildProcess({
    command: process.env.PYTHON || "python",
    args: ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"],
    cwd: rootDir,
    timeoutMs: 5000,
    stdio: "ignore",
  });
  assert.equal(pythonResult.ok, true);
} finally {
  process.chdir(previousCwd);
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
