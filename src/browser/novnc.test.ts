/* Copyright(C) 2024-2026, HJD (https://github.com/hjdhjd). All rights reserved.
 *
 * novnc.test.ts: Unit tests for on-demand x11vnc/noVNC helpers.
 */
import { buildNoVncCommands, isNoVncOnDemand } from "./novnc.ts";
import { describe, test } from "node:test";
import assert from "node:assert/strict";

describe("isNoVncOnDemand", () => {

  test("returns true only when NOVNC_ON_DEMAND is 1", () => {

    assert.equal(isNoVncOnDemand({}), false);
    assert.equal(isNoVncOnDemand({ NOVNC_ON_DEMAND: "0" }), false);
    assert.equal(isNoVncOnDemand({ NOVNC_ON_DEMAND: "true" }), false);
    assert.equal(isNoVncOnDemand({ NOVNC_ON_DEMAND: "1" }), true);
  });
});

describe("buildNoVncCommands", () => {

  test("uses -rfbauth when the VNC password file exists and -nopw otherwise", () => {

    const withAuth = buildNoVncCommands({ DISPLAY: ":99", NOVNC_PORT: "6080", VNC_PORT: "5900" }, true);

    assert.equal(withAuth.x11vnc.command, "x11vnc");
    assert.deepEqual(withAuth.x11vnc.args, [ "-display", ":99", "-forever", "-shared", "-rfbauth", "/root/.vnc/passwd", "-rfbport", "5900", "-quiet" ]);
    assert.equal(withAuth.novnc.command, "/usr/share/novnc/utils/novnc_proxy");
    assert.deepEqual(withAuth.novnc.args, [ "--vnc", "localhost:5900", "--listen", "6080" ]);

    const noAuth = buildNoVncCommands({ DISPLAY: ":42", NOVNC_PORT: "6081", VNC_PORT: "5901" }, false);

    assert.deepEqual(noAuth.x11vnc.args, [ "-display", ":42", "-forever", "-shared", "-nopw", "-rfbport", "5901", "-quiet" ]);
    assert.deepEqual(noAuth.novnc.args, [ "--vnc", "localhost:5901", "--listen", "6081" ]);
  });
});
