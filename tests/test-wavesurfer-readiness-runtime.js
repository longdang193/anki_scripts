import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
const source = fs.readFileSync(new URL("../packages/wavesurfer_anki/src/_player.js", import.meta.url), "utf8");

const browser = await chromium.launch();
try {
  for (const kind of ["insertion", "layout", "replacement", "superseded", "layout-timeout"]) {
    const page = await browser.newPage();
    await page.route("https://wave.test/**", async (route) => {
      const file = new URL(route.request().url()).pathname;
      let body = "";
      if (file === "/") {
        body = '<main id="qa"></main>';
      } else if (file === "/_player.js") {
        body = source;
      } else if (file.includes("wavesurfer.esm")) {
        // Stop at the boundary with the real audio library; readiness needs no media decoding.
        body = 'export default {create({container}) { window.created.push(container.dataset.card); throw Error("stop after observed create"); }}';
      } else {
        body = "export default {};";
      }
      await route.fulfill({ contentType: file === "/" ? "text/html" : "text/javascript", body });
    });
    try {
      await page.goto("https://wave.test/");
      await page.evaluate(async (kind) => {
        window.created = [];
        const originalRaf = window.requestAnimationFrame.bind(window);
        let frames = 0;
        // Keep Anki's two-frame handoff, then simulate a paused/throttled renderer.
        window.requestAnimationFrame = (cb) => ++frames <= 2 ? originalRaf(cb) : 0;
        const append = (card, hidden) => {
          document.querySelector("#qa").insertAdjacentHTML("beforeend",
            '<div id="playerContainer"><div id="waveform" data-card="' + card +
            '" style="width:' + (hidden ? "0px" : "100px") + '"></div></div>');
        };
        if (kind === "layout" || kind === "replacement" || kind === "layout-timeout") append("old", true);
        const { default: init } = await import("/_player.js");
        init({ wave: "test.wav" });
        await new Promise((resolve) => setTimeout(resolve, 120));
        if (kind === "layout") {
          document.querySelector("#waveform").style.width = "100px";
        } else if (kind !== "layout-timeout") {
          if (kind === "superseded") init({ wave: "test.wav", __ankiWaveDomReady: true });
          append("new", false);
        }
      }, kind);
      await page.waitForFunction(() => window.created.length > 0, null,
        { timeout: kind === "layout-timeout" ? 3500 : 850, polling: 20 });
      assert.deepEqual(await page.evaluate(() => window.created), [kind.startsWith("layout") ? "old" : "new"]);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log("WaveSurfer startup reacts to real Chromium DOM changes without frame polling");
