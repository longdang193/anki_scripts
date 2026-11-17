import { execFile, spawn } from "node:child_process";

export const DEFAULT_CHILD_TIMEOUT_MS = 120000;

function terminateProcess(proc) {
  if (!proc || proc.exitCode !== null) return Promise.resolve();

  if (process.platform === "win32") {
    return new Promise((resolve) => {
      execFile("taskkill", ["/pid", String(proc.pid), "/t", "/f"], {
        windowsHide: true,
      }, () => resolve());
    });
  }

  return new Promise((resolve) => {
    proc.kill("SIGTERM");
    const forceTimer = setTimeout(() => {
      if (proc.exitCode === null) proc.kill("SIGKILL");
      resolve();
    }, 500);
    proc.once("close", () => {
      clearTimeout(forceTimer);
      resolve();
    });
  });
}

export function runChildProcess({
  command,
  args = [],
  label,
  timeoutMs = DEFAULT_CHILD_TIMEOUT_MS,
  stdio = "inherit",
}) {
  return new Promise((resolve) => {
    let proc;
    let settled = false;
    let timedOut = false;
    let timeoutTermination = null;
    let timeoutHandle = null;

    const settle = (result) => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) clearTimeout(timeoutHandle);
      resolve(result);
    };

    try {
      proc = spawn(command, args, { stdio, windowsHide: true });
    } catch (error) {
      settle({ ok: false, reason: "spawn_error", error });
      return;
    }

    proc.once("error", (error) => {
      if (timedOut) return;
      settle({ ok: false, reason: "spawn_error", error });
    });

    proc.once("close", (code) => {
      if (timedOut) {
        timeoutTermination?.then(() => settle({ ok: false, reason: "timeout", code }));
        return;
      }
      settle({ ok: code === 0, reason: code === 0 ? "passed" : "exit", code });
    });

    timeoutHandle = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      timeoutTermination = terminateProcess(proc);
      timeoutTermination.then(() => settle({ ok: false, reason: "timeout", code: proc.exitCode }));
    }, timeoutMs);

    if (label) proc.once("spawn", () => console.log(`⏱️ ${label} started`));
  });
}
