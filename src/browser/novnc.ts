/* Copyright(C) 2024-2026, HJD (https://github.com/hjdhjd). All rights reserved.
 *
 * novnc.ts: On-demand x11vnc and noVNC lifecycle when NOVNC_ON_DEMAND=1.
 *
 * By default docker-entrypoint.sh runs x11vnc and novnc_proxy for the lifetime of the container, which holds a shadow copy of the Xvfb framebuffer and a Python
 * websockify process even when nobody is signing in. When NOVNC_ON_DEMAND=1, docker-entrypoint.sh leaves them stopped at boot and this module starts them for
 * the duration of /auth/login and stops their process groups on /auth/done, tab close, timeout, browser crash, or server shutdown.
 */
import type { ChildProcess } from "node:child_process";
import { LOG } from "../utils/index.ts";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";

const VNC_PASSWD_PATH = "/root/.vnc/passwd";
const NOVNC_PROXY_PATH = "/usr/share/novnc/utils/novnc_proxy";

/**
 * Returns true when on-demand noVNC is enabled (NOVNC_ON_DEMAND=1).
 * @param env - The environment to read. Defaults to the process environment.
 * @returns True when x11vnc and noVNC should run only during login mode.
 */
export function isNoVncOnDemand(env: Readonly<Record<string, string | undefined>> = process.env): boolean {

  return env["NOVNC_ON_DEMAND"] === "1";
}

/**
 * Builds the x11vnc and novnc_proxy command lines for the current environment. Pure so it can be unit-tested without spawning processes.
 * @param env - The environment variables (DISPLAY, VNC_PORT, NOVNC_PORT).
 * @param hasPasswdFile - Whether /root/.vnc/passwd exists.
 * @returns The x11vnc and novnc_proxy commands and arguments.
 */
export function buildNoVncCommands(env: Readonly<Record<string, string | undefined>> = process.env,
  hasPasswdFile: boolean = existsSync(VNC_PASSWD_PATH)): {
    readonly novnc: { readonly args: string[]; readonly command: string };
    readonly x11vnc: { readonly args: string[]; readonly command: string };
  } {

  const display = env["DISPLAY"] ?? ":99";
  const vncPort = env["VNC_PORT"] ?? "5900";
  const novncPort = env["NOVNC_PORT"] ?? "6080";
  const authArgs = hasPasswdFile ? [ "-rfbauth", VNC_PASSWD_PATH ] : [ "-nopw" ];

  return {

    novnc: { args: [ "--vnc", "localhost:" + vncPort, "--listen", novncPort ], command: NOVNC_PROXY_PATH },
    x11vnc: { args: [ "-display", display, "-forever", "-shared", ...authArgs, "-rfbport", vncPort, "-quiet" ], command: "x11vnc" }
  };
}

let runningChildren: ChildProcess[] = [];

/**
 * Terminates a detached child's entire process group (best effort). Killing the negative PID ensures shell wrappers like novnc_proxy also terminate their
 * child websockify process.
 * @param child - The spawned child process.
 */
function killProcessGroup(child: ChildProcess): void {

  if(child.pid === undefined) {

    return;
  }

  try {

    process.kill(-child.pid, "SIGTERM");
  } catch {

    try {

      child.kill("SIGTERM");
    } catch {

      // Process already exited.
    }
  }
}

/**
 * Starts x11vnc and novnc_proxy on demand when NOVNC_ON_DEMAND=1. No-op when disabled or already running.
 */
export function startOnDemandNoVnc(): void {

  if(!isNoVncOnDemand() || (runningChildren.length > 0)) {

    return;
  }

  const commands = buildNoVncCommands();
  const spawned: ChildProcess[] = [];

  for(const spec of [ commands.x11vnc, commands.novnc ]) {

    try {

      const child = spawn(spec.command, spec.args, { detached: true, stdio: "ignore" });

      child.on("error", (error: Error) => {

        LOG.warn("On-demand %s failed: %s.", spec.command, error.message);
      });
      child.unref();
      spawned.push(child);
    } catch(error) {

      LOG.warn("Could not start on-demand %s: %s.", spec.command, (error as Error).message);
    }
  }

  runningChildren = spawned;

  if(spawned.length > 0) {

    LOG.info("Started on-demand x11vnc/noVNC for login session (port %s).", process.env["NOVNC_PORT"] ?? "6080");
  }
}

/**
 * Stops any on-demand x11vnc and novnc_proxy processes started for login mode. Safe to call when none are running.
 */
export function stopOnDemandNoVnc(): void {

  if(runningChildren.length === 0) {

    return;
  }

  const toStop = runningChildren;

  runningChildren = [];

  for(const child of toStop) {

    killProcessGroup(child);
  }

  LOG.info("Stopped on-demand x11vnc/noVNC.");
}
