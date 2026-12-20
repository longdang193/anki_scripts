import { execFile, spawn } from "node:child_process";

export const DEFAULT_CHILD_TIMEOUT_MS = 120000;
export const SKIPPED_TEST_EXIT_CODE = 77;

function hasExited(proc) {
  return proc.exitCode !== null || proc.signalCode !== null;
}

function isProcessGroupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function waitForExit(proc, timeoutMs, checkProcessGroup = false) {
  if (!proc) return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const deadline = Date.now() + timeoutMs;
    let pollHandle = null;
    const finish = (exited) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      if (pollHandle) clearTimeout(pollHandle);
      proc.removeListener("close", onClose);
      resolve(exited);
    };
    const check = () => {
      const exited = hasExited(proc) && (!checkProcessGroup || !isProcessGroupAlive(proc.pid));
      if (exited || Date.now() >= deadline) {
        finish(exited);
        return;
      }
      pollHandle = setTimeout(check, 25);
    };
    const onClose = check;
    const timeoutHandle = setTimeout(() => finish(false), timeoutMs);
    proc.once("close", onClose);
    check();
  });
}

async function terminateProcess(proc) {
  if (!proc) return { terminated: true, method: "already-exited" };
  if (process.platform === "win32" ? hasExited(proc) : hasExited(proc) && !isProcessGroupAlive(proc.pid)) {
    return { terminated: true, method: "already-exited" };
  }

  if (process.platform === "win32") {
    const taskkillSucceeded = await new Promise((resolve) => {
      execFile("taskkill", ["/pid", String(proc.pid), "/t", "/f"], {
        windowsHide: true,
        timeout: 1000,
      }, (error) => resolve(!error));
    });
    if (taskkillSucceeded && await waitForExit(proc, 500)) {
      return { terminated: true, method: "taskkill" };
    }
  } else {
    try { process.kill(-proc.pid, "SIGTERM"); } catch {}
    if (await waitForExit(proc, 500, true)) {
      return { terminated: true, method: "sigterm" };
    }
  }

  if (process.platform === "win32") {
    try { proc.kill(); } catch {}
  } else {
    try { process.kill(-proc.pid, "SIGKILL"); } catch {}
  }
  return {
    terminated: await waitForExit(proc, 500, process.platform !== "win32"),
    method: process.platform === "win32" ? "kill-fallback" : "sigkill",
  };
}

export function runChildProcess({
  command,
  args = [],
  label,
  timeoutMs = DEFAULT_CHILD_TIMEOUT_MS,
  stdio = "inherit",
  cwd,
  env,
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
      proc = spawn(command, args, {
        stdio,
        windowsHide: true,
        cwd,
        env,
        detached: process.platform !== "win32",
      });
    } catch (error) {
      settle({ ok: false, reason: "spawn_error", error, pid: null });
      return;
    }
    const pid = proc.pid;

    proc.once("error", (error) => {
      if (timedOut) return;
      settle({ ok: false, reason: "spawn_error", error, pid });
    });

    proc.once("close", (code) => {
      if (timedOut) {
        timeoutTermination?.then(({ terminated }) => settle({
          ok: false,
          reason: terminated ? "timeout" : "termination_failed",
          code,
          pid,
          terminated,
        }));
        return;
      }
      if (process.platform !== "win32" && isProcessGroupAlive(pid)) {
        timedOut = true;
        timeoutTermination = terminateProcess(proc);
        timeoutTermination.then(({ terminated }) => settle({
          ok: false,
          reason: terminated ? "timeout" : "termination_failed",
          code,
          pid,
          terminated,
        }));
        return;
      }
      settle({ ok: code === 0, reason: code === 0 ? "passed" : "exit", code, pid });
    });

    timeoutHandle = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      timeoutTermination = terminateProcess(proc);
      timeoutTermination.then(({ terminated }) => settle({
        ok: false,
        reason: terminated ? "timeout" : "termination_failed",
        code: proc.exitCode,
        pid,
        terminated,
      }));
    }, timeoutMs);

    if (label) proc.once("spawn", () => console.log(`⏱️ ${label} started`));
  });
}
