import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";
import { execFileSync } from "node:child_process";

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const manifest = JSON.parse(await read("../tools/deploy-config.json"));
const files = {
  ...manifest.sharedScripts, ...manifest.sharedStyles, ...manifest.sharedData,
  ...manifest.packages.gv.styles,
};
const assets = new Map(await Promise.all(Object.entries(files).map(async ([file, name]) => ["/" + name, await read("../" + file)])));
const modelCss = await read("../note_types/german_vocab/styles/model.css");
const installedLegacyModelCss = modelCss.replace("max-width: min(100%, 500px);", "max-width: 500px;");
const front = execFileSync(process.env.PYTHON || "python", ["tools/setup_note_types.py", "vocab_german_v3", "--print-front", "IMAGE_Q"], { encoding: "utf8" });
const picture = (w, h) => `<img src="/image.svg?w=${w}&h=${h}" width="${w}" height="${h}">`;
function render(image) {
  const fields = { image_question: image, word: "vorlegen", word_inf: "vorlegen", meaning: "vorlegen = to present", de_1: "Bitte vorlegen", en_1: "Please present the document" };
  return front.replace(/{{#(\w+)}}([\s\S]*?){{\/\1}}/g, (_, field, body) => fields[field] ? body : "")
    .replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => fields[field] ?? "");
}
const origin = "https://mobile-hint-fixture.test";
const browser = await chromium.launch();
try {
  for (const [label, options] of [["phone", devices["Pixel 7"]], ["narrow phone", { ...devices["Pixel 7"], viewport: { width: 320, height: 560 }, screen: { width: 320, height: 560 } }], ["desktop", { viewport: { width: 1280, height: 800 } }]]) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    let html;
    await page.route(origin + "/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: html });
      if (url.pathname === "/image.svg") return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${url.searchParams.get("w")}" height="${url.searchParams.get("h")}"><rect width="100%" height="100%" fill="blue"/></svg>` });
      if (assets.has(url.pathname)) return route.fulfill({ contentType: url.pathname.endsWith(".css") ? "text/css" : url.pathname.endsWith(".js") ? "text/javascript" : "text/plain", body: assets.get(url.pathname) });
      return route.fulfill({ status: 404 });
    });
    for (const [w, h, count, legacyModel] of [[2000, 800, 1], [800, 2400, 3], [120, 80, 1], [2000, 1500, 1, true]]) {
      html = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${legacyModel ? installedLegacyModelCss : modelCss}</style><body class="card ${label !== "desktop" ? `mobile android${label === "narrow phone" ? " night_mode" : ""}` : ""}"><div id="qa">${render(Array(count).fill(picture(w, h)).join(""))}</div></body>`;
      await page.goto(origin);
      await page.locator(".gv-image-question img").last().evaluate(img => img.decode());
      await page.locator("#meaning .blurred-rest").first().waitFor();
      const geometry = () => page.evaluate(() => {
        const button = document.getElementById("hintButton"), b = button.getBoundingClientRect();
        const root = document.documentElement;
        return { width: root.clientWidth, height: root.clientHeight, scrollWidth: root.scrollWidth,
          scrollHeight: root.scrollHeight, x: b.left, right: b.right, bottom: b.bottom, top: b.top,
          position: getComputedStyle(button).position, hit: document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2) === button,
          images: [...document.querySelectorAll(".gv-image-question img")].map(img => {const r = img.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height};})};
      });
      const initial = await geometry();
      console.log(label, w, h, legacyModel ? "legacy model" : "current model", JSON.stringify(initial));
      assert.ok(initial.scrollWidth <= initial.width + 1, `${label}: image must not widen the reviewer viewport`);
      for (const img of initial.images) {
        assert.ok(img.left >= 0 && img.right <= initial.width + 1 && img.width <= 500 && img.height <= 500);
        if (w === 120) assert.equal(img.width, 120, "small images must not be enlarged");
      }
      if (label !== "desktop") {
        assert.equal(initial.position, "fixed");
        assert.ok(initial.top >= 0 && Math.abs(initial.bottom - initial.height) <= 1 && initial.hit, "hint must be visible and tappable before scrolling");
        const hidden = await page.locator("#meaning .blurred-rest").count();
        await page.locator("#hintButton").tap();
        await page.waitForFunction(old => document.querySelectorAll("#meaning .blurred-rest").length < old, hidden);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const scrolled = await geometry();
        assert.ok(Math.abs(scrolled.bottom - scrolled.height) <= 1 && scrolled.hit, "hint must remain reachable after scrolling");
        const remaining = await page.locator("#meaning .blurred-rest").count();
        await page.locator("#hintButton").tap();
        await page.waitForFunction(old => document.querySelectorAll("#meaning .blurred-rest").length < old, remaining);
      } else {
        assert.equal(initial.position, "static", "desktop flow must not change");
      }
    }
    await context.close();
  }
} finally { await browser.close(); }
console.log("Mobile and desktop IMAGE_Q hint and oversized image layout passed");
