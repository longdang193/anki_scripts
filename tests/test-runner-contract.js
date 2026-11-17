import assert from "node:assert/strict";
import process from "node:process";
import { runChildProcess } from "./run-child-process.js";

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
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

const spawnResult = await runChildProcess({
  command: "anki-scripts-command-that-does-not-exist",
  label: "spawn fixture",
  timeoutMs: 1000,
  stdio: "ignore",
});
assert.equal(spawnResult.ok, false);
assert.equal(spawnResult.reason, "spawn_error");

console.log("Test runner child-process contract tests passed");
