import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const [front, baseCss, scheduler] = await Promise.all([
  read("../note_types/german_vocab/german_vocab_card_1_01_front.html"),
  read("../note_types/german_vocab/styles/card-base.css"),
  read("../note_types/german_vocab/adaptive-word-desktop-scheduling.js"),
]);

function render(optIn = true) {
  const branch = /{{([#^])adaptive_word_gloss}}([\s\S]*?){{\/adaptive_word_gloss}}/g;
  return front.replace(branch, (_, mode, contents) => ((mode === "#") === optIn ? contents : ""))
    .replace(/{{[#^]\w+}}|{{\/\w+}}/g, "")
    .replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => ({
      word: "die Reihenfolge",
      adaptive_word_gloss: "the sequence",
      de_1_audio: "[sound:sentence.mp3]",
      word_audio: "[sound:word.mp3]",
    }[field] ?? ""));
}
const adaptive = render();
const legacy = render(false);
assert.match(legacy, /\[sound:sentence\.mp3\][\s\S]*\[sound:word\.mp3\]/);
assert.doesNotMatch(legacy, /data-gv-adaptive-controller/);
assert.match(adaptive, /href="_gv_card-base\.css"/);
assert.match(adaptive, /href="_gv_card-components\.css"/);
assert.doesNotMatch(adaptive, /_gv_adaptiveWord\.js/);
assert.doesNotMatch(adaptive, /\[sound:|id="playerContainer"|type="audio/);
const base = "https://adaptive-word.test";
const browser = await chromium.launch();
try {
  const context = await browser.newContext(devices["Pixel 7"]);
  const page = await context.newPage();
  let standaloneScriptRequests = 0;
  await page.route(base + "/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/_gv_adaptiveWord.js") {
      standaloneScriptRequests++;
      return route.abort();
    }
    if (path === "/desktop-scheduling-fixture.js") {
      const body = "export function install(states) {\n" + scheduler + "\n}";
      return route.fulfill({ contentType: "text/javascript", body });
    }
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: path === "/_gv_card-base.css" ? baseCss : "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
  });
  async function check(expected) {
    const card = page.locator("[data-gv-adaptive-word]");
    await card.waitFor({ state: "visible" });
    assert.equal(await card.getAttribute("data-direction"), expected);
    assert.equal(await card.evaluate(node => getComputedStyle(node).display), "flex");
    assert.equal(await card.locator(".gv-word-header").first().evaluate(node => getComputedStyle(node).fontSize), "28px");
    assert.equal((await card.innerText()).trim(), expected === "reverse" ? "the sequence" : "die Reihenfolge");
  }
  for (const [type, days, expected, failure = ""] of [
    [0, 0, "forward"], [2, 59, "forward"], [2, 60, "reverse"], [2, 90, "reverse"],
    [2, 24, "forward"], [3, 90, "forward"], [2, -60, "forward"], [2, 60, "forward", "error"],
    [2, 60, "forward", "different-card"], [2, 60, "forward", "slow"],
  ]) {
    const mobile = await browser.newContext(devices["Pixel 7"]);
    const fixture = await mobile.newPage();
    await fixture.addInitScript(({ type, days, failure }) => {
      const ok = (value) => ({ success: true, value });
      let calls = 0;
      globalThis.AnkiDroidJS = class {
        async ankiGetCardId() { return ok(failure === "different-card" ? String(++calls) : "one"); }
        async ankiGetCardType() { return ok(type); }
        async ankiGetCardInterval() {
          if (failure === "error") return { success: false, value: -1 };
          if (failure === "slow") await new Promise((resolve) => setTimeout(resolve, 1200));
          return ok(days);
        }
      };
    }, { type, days, failure });
    await fixture.route(base + "/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/_gv_adaptiveWord.js") {
        standaloneScriptRequests++;
        return route.abort();
      }
      if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
    });
    try {
      await fixture.goto(base);
      const card = fixture.locator("[data-gv-adaptive-word]");
      await card.waitFor({ state: "visible" });
      assert.equal(await card.getAttribute("data-direction"), expected, failure || String(days));
      assert.equal((await card.innerText()).trim(), expected === "reverse" ? "the sequence" : "die Reihenfolge");
      if (failure === "slow") {
        await fixture.waitForTimeout(500);
        assert.equal(await card.getAttribute("data-direction"), "forward");
      }
    } finally { await mobile.close(); }
  }

  await page.goto(base);
  await check("forward");
  assert.equal(standaloneScriptRequests, 0, "direction selection must not wait on a separate module");
  // A published bridge may still be waiting for this question's ticket.
  await page.goto(base);
  await page.evaluate(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => null };
    setTimeout(() => { globalThis.gvAdaptiveWordDesktop.read = () => Promise.resolve(60); }, 100);
  });
  await check("reverse");

  await page.goto(base);
  // Mount the canonical front before either Desktop global is available.
  assert.equal(await page.evaluate(() => typeof globalThis.anki), "undefined");
  assert.equal(await page.locator("[data-gv-adaptive-word]").isVisible(), false,
    "the first question should wait for late Desktop startup");
  await page.evaluate(async (adaptive) => {
    const callbacks = [];
    globalThis.anki = {
      mutateNextCardStates(key, fn) { callbacks.push({ key, fn }); return Promise.resolve(); },
    };
    const show = (html) => {
      document.body.innerHTML = html;
      const embedded = document.querySelector("script[data-gv-adaptive-controller]");
      const live = document.createElement("script");
      live.text = embedded.text;
      embedded.replaceWith(live);
    };
    const { install } = await import("./desktop-scheduling-fixture.js");
    install({ current: { normal: { review: { scheduledDays: 60 } } } });
    setTimeout(() => { globalThis._showQuestion = show; }, 100);
    globalThis.queue = (key) => {
      anki.mutateNextCardStates(key, () => {});
      _showQuestion(adaptive);
    };
    globalThis.respond = (key, current) => callbacks.find((x) => x.key === key).fn({ current });
  }, adaptive);
  await check("reverse"); // First question was mounted before the scheduler initialized.
  await page.evaluate(() => {
    queue("slow old");
    queue("current");
    return respond("slow old", { normal: { review: { scheduledDays: 90 } } });
  });
  assert.equal(await page.locator("[data-gv-adaptive-word]").isVisible(), false, "older callback must not reveal the current prompt");
  await page.evaluate(() => respond("current", { normal: { review: { scheduledDays: 59 } } }));
  await check("forward");
  await page.evaluate(() => {
    queue("filtered");
    return respond("filtered", { filtered: { rescheduling: { originalState: { review: { scheduledDays: 60 } } } } });
  });
  await check("reverse");
  await page.evaluate(() => {
    queue("relearning");
    return respond("relearning", { normal: { relearning: { review: { scheduledDays: 90 } } } });
  });
  await check("forward");
  // If two native evaluations occur before the hook exists, neither snapshot
  // is safely identifiable. Do not reverse this unstamped question from stale stats.
  await page.goto(base);
  await page.evaluate(async () => {
    globalThis.anki = { mutateNextCardStates() {} };
    const { install } = await import("./desktop-scheduling-fixture.js");
    install({ current: { normal: { review: { scheduledDays: 90 } } } });
    install({ current: { normal: { review: { scheduledDays: 60 } } } });
    globalThis._showQuestion = () => {};
  });
  await page.waitForFunction(() => Boolean(globalThis.gvAdaptiveWordDesktop));
  await check("forward");
} finally {
  await browser.close();
}
console.log("Passed adaptive WORD browser coverage on Android-style and desktop transports");
