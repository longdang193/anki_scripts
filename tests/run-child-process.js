import { execFile, spawn } from "node:child_process";

export const DEFAULT_CHILD_TIMEOUT_MS = 120000;

function hasExited(proc) {
  return proc.exitCode !== null || proc.signalCode !== null;
}

function waitForExit(proc, timeoutMs) {
  if (!proc || hasExited(proc)) return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (exited) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      proc.removeListener("close", onClose);
      resolve(exited);
    };
    const onClose = () => finish(true);
    const timeoutHandle = setTimeout(() => finish(hasExited(proc)), timeoutMs);
    proc.once("close", onClose);
  });
}

async function terminateProcess(proc) {
  if (!proc || hasExited(proc)) return { terminated: true, method: "already-exited" };

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      execFile("taskkill", ["/pid", String(proc.pid), "/t", "/f"], {
        windowsHide: true,
      }, () => resolve());
    });
    if (await waitForExit(proc, 500)) return { terminated: true, method: "taskkill" };
  } else {
    try { proc.kill("SIGTERM"); } catch {}
    if (await waitForExit(proc, 500)) return { terminated: true, method: "sigterm" };
  }

  try { proc.kill(process.platform === "win32" ? undefined : "SIGKILL"); } catch {}
  return {
    terminated: await waitForExit(proc, 500),
    method: process.platform === "win32" ? "kill-fallback" : "sigkill",
  };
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
