import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
const source = fs.readFileSync(new URL("../packages/wavesurfer_anki/src/_player.js", import.meta.url), "utf8");

// Chromium verifies browser signals; this is not an Anki-host smoke test.
const browser = await chromium.launch();
try {
  for (const kind of ["insertion", "layout", "replacement", "superseded", "layout-timeout", "layout-fallback-class", "layout-fallback-style", "layout-fallback-stylesheet", "layout-detached", "detached-then-replacement", "legacy-insertion", "legacy-layout", "legacy-timeout"]) {
    const page = await browser.newPage();
    let releaseStylesheet;
    const pendingStylesheet = new Promise((resolve) => { releaseStylesheet = resolve; });
    await page.route("https://wave.test/**", async (route) => {
      const file = new URL(route.request().url()).pathname;
      let body = "";
      if (file === "/late.css") {
        await pendingStylesheet;
        await route.fulfill({ contentType: "text/css", body: "#waveform { width: 100px !important; }" });
        return;
      }
      if (file === "/") {
        body = '<style>.collapsed { display: none; }</style><main id="qa"></main>';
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
      // Initialize Playwright's own observer before suppressing the webview API.
      await page.waitForFunction(() => true);
      await page.evaluate(async (kind) => {
        window.created = [];
        if (kind.startsWith("legacy")) window.MutationObserver = window.ResizeObserver = undefined;
        if ((kind.startsWith("layout-fallback") || kind === "layout-timeout")) window.ResizeObserver = undefined;
        const originalRaf = window.requestAnimationFrame.bind(window);
        let frames = 0;
        // Keep Anki's two-frame handoff, then simulate a paused/throttled renderer.
        window.requestAnimationFrame = (cb) => ++frames <= 2 ? originalRaf(cb) : 0;
        const append = (card, hidden) => {
          document.querySelector("#qa").insertAdjacentHTML("beforeend",
            '<div id="playerContainer"><div id="waveform" data-card="' + card +
            '" style="width:' + (hidden ? "0px" : "100px") + '"></div></div>');
        };
        if (kind.startsWith("layout") || ["replacement", "detached-then-replacement", "legacy-layout", "legacy-timeout"].includes(kind)) append("old", true);
        if (kind === "layout-fallback-class") {
          document.querySelector("#waveform").style.width = "100px";
          document.querySelector("#qa").classList.add("collapsed");
        }
        const { default: init } = await import("/_player.js");
        window.initPlayer = init;
        window.appendWaveform = append;
        init({ wave: "test.wav" });
      }, kind);
      await page.waitForFunction(() => typeof window.__ankiWavePendingReadiness === "function", null,
        { timeout: 5000, polling: 20 });
      await page.evaluate((kind) => {
        if (kind === "layout-fallback-class") {
          document.querySelector("#qa").classList.remove("collapsed");
        } else if (["layout", "layout-fallback-style", "legacy-layout"].includes(kind)) {
          document.querySelector("#waveform").style.width = "100px";
        } else if (kind === "layout-fallback-stylesheet") {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = "/late.css";
          link.addEventListener("load", () => { window.stylesheetLoaded = true; });
          document.head.append(link);
        } else if (["layout-detached", "detached-then-replacement"].includes(kind)) {
          document.querySelector("#playerContainer").remove();
        } else if (!["layout-timeout", "legacy-timeout"].includes(kind)) {
          if (kind === "superseded") window.initPlayer({ wave: "test.wav", __ankiWaveDomReady: true });
          window.appendWaveform("new", false);
        }
      }, kind);
      if (kind === "detached-then-replacement") {
        await page.waitForTimeout(100);
        assert.deepEqual(await page.evaluate(() => window.created), []);
        await page.evaluate(() => window.appendWaveform("new", false));
        await page.waitForFunction(() => window.created.length === 1, null, { timeout: 5000, polling: 20 });
        assert.deepEqual(await page.evaluate(() => window.created), ["new"]);
      } else if (kind === "layout-detached" || kind === "legacy-timeout") {
        await page.waitForFunction(() => window.__ankiWavePendingReadiness === null, null, { timeout: 5000, polling: 20 });
        assert.deepEqual(await page.evaluate(() => window.created), []);
      } else if (kind === "layout-timeout" || kind === "layout-fallback-stylesheet") {
        await page.waitForTimeout(2100);
        assert.deepEqual(await page.evaluate(() => window.created), []);
        if (kind === "layout-fallback-stylesheet") {
          releaseStylesheet();
          await page.waitForFunction(() => window.stylesheetLoaded, null, { timeout: 5000, polling: 20 });
          assert.equal(await page.locator("#waveform").evaluate((el) => el.getBoundingClientRect().width), 100);
        } else {
          await page.evaluate(() => { document.querySelector("#waveform").style.width = "100px"; });
        }
        await page.waitForFunction(() => window.created.length === 1, null, { timeout: 5000, polling: 20 });
        assert.equal(await page.evaluate(() => window.__ankiWavePendingReadiness), null);
      } else {
        await page.waitForFunction(() => window.created.length > 0, null,
          { timeout: 5000, polling: 20 });
        assert.deepEqual(await page.evaluate(() => window.created), [kind.startsWith("layout") || kind === "legacy-layout" ? "old" : "new"]);
      }
    } catch (error) {
      throw new Error("WaveSurfer readiness: " + kind, { cause: error });
    } finally {
      releaseStylesheet();
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log("WaveSurfer startup reacts to real Chromium DOM changes without frame polling");
