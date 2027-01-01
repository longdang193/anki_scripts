import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";
import { createHash } from "node:crypto";
import { adaptiveAudioTracks } from "../src/adaptiveWordAudio.js";

const clipGroups = [["sentence.mp3"], ["word.ogg"]];
assert.deepEqual(adaptiveAudioTracks({ version: 1, entries: { key: clipGroups } }, "key"), clipGroups);
for (const name of ["https://example.invalid/clip.mp3", "../clip.mp3", "clip.jpeg", "x\\clip.wav"]) {
  assert.deepEqual(adaptiveAudioTracks({ version: 1, entries: { key: [[name], []] } }, "key"), []);
}

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const [baseCss, sharedCss, scheduler] = await Promise.all([
  read("../note_types/german_vocab/styles/card-base.css"),
  read("../src/styles/card-base-shared.css"),
  read("../packages/adaptive_review/desktop-scheduling.js"),
]);
const front = execFileSync(process.env.PYTHON || "python",
  ["tools/setup_note_types.py", "vocab_german_v3", "--print-front", "WORD"], { encoding: "utf8" });
const fields = {
  word: "Röntgenstrahlen",
  meaning: "X-rays",
  meaning_2: "X-radiation",
  de_1: "Röntgenstrahlen können Knochen sichtbar machen.",
  en_1: "X-rays can make bones visible.",
  word_audio: "[sound:word.mp3]",
  de_1_audio: "[sound:sentence.mp3]",
};
function render(options = fields) {
  let html = front;
  const section = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while (html.includes("{{/")) {
    const next = html.replace(section, (_, mode, field, contents) =>
      ((mode === "#") === Boolean(options[field])) ? contents : "");
    assert.notEqual(next, html, "all Anki sections must resolve");
    html = next;
  }
  return html.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => options[field] ?? "");
}
const adaptive = render();
const legacy = render({ ...fields, meaning: "", meaning_2: "" });
assert.match(legacy, /\[sound:word\.mp3\][\s\S]*\[sound:sentence\.mp3\]/);
assert.match(adaptive, /href="_gv_card-base\.css"/);
assert.match(adaptive, /href="_gv_card-components\.css"/);
assert.doesNotMatch(adaptive, /adaptive_word_gloss|<!-- @include|\[sound:|id="playerContainer"|type="audio/);
assert.match(adaptive, /class="gv-card gv-card--reverse"/);
assert.match(adaptive, /X-rays can make bones visible/);
assert.doesNotMatch(render({ ...fields, meaning: "" }), /\[sound:/,
  "a secondary meaning by itself must also suppress native front autoplay");

const assets = new Map(await Promise.all([
  ["/_noteLinkRenderer.js", "../src/noteLinkRenderer.js"],
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
  ["/_pronunciationTooltips.js", "../src/pronunciationTooltips.js"],
  ["/_contextHighlighter.js", "../src/contextHighlighter.js"],
  ["/_gv_adaptiveWordAudio.js", "../src/adaptiveWordAudio.js"],
  ["/_adaptiveReview.js", "../src/adaptiveReview.js"],
  ["/_blur-exclude-words.txt", "../src/blur-exclude-words.txt"],
].map(async ([name, file]) => [name, await read(file)])));
function serveAsset(route, path) {
  return route.fulfill({ contentType: path.endsWith(".js") ? "text/javascript" : "text/plain", body: assets.get(path) });
}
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
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: path === "/_gv_card-base.css" ? baseCss : "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
  });
  async function check(expected) {
    const card = page.locator("[data-gv-adaptive-word]");
    await card.waitFor({ state: "visible" });
    assert.equal(await card.getAttribute("data-direction"), expected);
    if (expected === "reverse") {
      assert.equal(await card.locator("#meaning").innerText(), "X-rays");
      assert.equal(await card.locator("#meaning2").innerText(), "X-radiation");
      assert.equal(await card.locator(".gv-meaning-translation").first().innerText(), "X-rays can make bones visible.");
      assert.equal((await card.locator("#contextShuffled .blurred-rest").allTextContents()).join(""), "öntgenstrahlen");
      assert.equal(await card.locator(".gv-word-header").count(), 1);
      assert.equal((await card.locator("#reverseWord .blurred-rest").allTextContents()).join(""), "öntgenstrahlen");
      assert.equal(await card.locator("#gv-data-cache").count(), 1);
    } else {
      assert.equal(await card.locator(".gv-word-header").innerText(), "Röntgenstrahlen");
      assert.equal(await card.locator(".gv-card--reverse").count(), 0);
    }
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
      if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
    });
    try {
      await fixture.goto(base);
      const card = fixture.locator("[data-gv-adaptive-word]");
      await card.waitFor({ state: "visible" });
      assert.equal(await card.getAttribute("data-direction"), expected, failure || String(days));
      if (expected === "reverse") {
        assert.equal(await card.locator("#meaning").innerText(), "X-rays");
        assert.ok(await card.locator("#contextShuffled .blurred-rest").count());
      } else {
        assert.equal(await card.locator(".gv-word-header").innerText(), "Röntgenstrahlen");
      }
      if (failure === "slow") {
        await fixture.waitForTimeout(500);
        assert.equal(await card.getAttribute("data-direction"), "forward");
      }
    } finally { await mobile.close(); }
  }

  // Exact user note has no show_reverse gate. Adaptive WORD must still
  // mount the canonical reverse front at 60+ days and test its explicit nur.
  const nurFields={word:"nur",word_inf:"",word_variants:"",meaning:"nur = only, just",de_1:"Das kostet nur fünf Euro.",en_1:"It costs only five euros.",show_reverse:""};
  const phraseFields={...nurFields,word:"etwas herstellen",meaning:"etwas herstellen = to manufacture",de_1:"Wir wollen etwas herstellen.",en_1:"We want to manufacture something."};
  const bitteFields={...nurFields,word:"Bitte (a)",word_inf:"Bitte",word_variants:"Bitte; Bitten",meaning:"die Bitte = request",de_1:"Ich habe noch eine Bitte.",en_1:"I have one more request."};
  const originalExclusions=assets.get("/_blur-exclude-words.txt");
  assets.set("/_blur-exclude-words.txt", originalExclusions+"\nBITTE\n");
  for(const [note,expected,android] of [[nurFields,"ur",true],[nurFields,"ur",false],[phraseFields,"erstellen",true],[phraseFields,"erstellen",false],[bitteFields,"itte",true],[bitteFields,"itte",false]]) {
    const nurPage=await context.newPage();
    await nurPage.addInitScript(android=>{
      if(android) {
        const ok=value=>({success:true,value});
        globalThis.AnkiDroidJS=class { async ankiGetCardId(){return ok("nur")} async ankiGetCardType(){return ok(2)} async ankiGetCardInterval(){return ok(60)} };
      } else {
        globalThis.anki={mutateNextCardStates(){}};
        globalThis.gvAdaptiveWordDesktop={read:()=>60};
      }
    },android);
    await nurPage.route(base+"/**",route=>{
      const path=new URL(route.request().url()).pathname;
      if(assets.has(path))return serveAsset(route,path);
      if(path.endsWith(".css"))return route.fulfill({contentType:"text/css",body:""});
      return route.fulfill({contentType:"text/html; charset=utf-8",body:"<!doctype html>"+render(note)});
    });
    await nurPage.goto(base);
    const reverse=nurPage.locator('[data-gv-adaptive-word][data-direction="reverse"]');
    await reverse.waitFor({state:"visible"});
    assert.equal((await reverse.locator("#reverseWord .blurred-rest").allTextContents()).join(""),expected,`header on ${android?"Android":"Desktop"}`);
    assert.equal((await reverse.locator("#meaning .blurred-rest").allTextContents()).join(""),expected,`meaning on ${android?"Android":"Desktop"}`);
    assert.equal((await reverse.locator("#contextShuffled .blurred-rest").allTextContents()).join(""),expected,`context on ${android?"Android":"Desktop"}`);
    assert.equal(await reverse.locator(".gv-meaning-translation").innerText(),note.en_1);
    await reverse.locator("#hintButton").click();
    assert.equal((await reverse.locator("#contextShuffled .blurred-rest").allTextContents()).join(""),expected.slice(1));
    assert.equal((await reverse.locator("#reverseWord .blurred-rest").allTextContents()).join(""),expected.slice(1));
    await nurPage.close();
  }

  assets.set("/_blur-exclude-words.txt",originalExclusions);
  const lookup = createHash("sha256")
    .update(JSON.stringify([fields.word, fields.de_1, fields.meaning, true, true]))
    .digest("hex");
  const audioIndex = JSON.stringify({ version: 1, entries: { [lookup]: clipGroups } });
  // The actual assembled front starts audio only after committing to forward.
  for (const [days, autoplay, expected, android] of [
    [59, true, "forward", false], [59, false, "forward", true],
    [60, true, "reverse", false], [60, true, "reverse", true],
  ]) {
    const audioPage = await context.newPage();
    await audioPage.addInitScript(({ days, android }) => {
      if (android) {
        const ok = value => ({ success: true, value });
        globalThis.AnkiDroidJS = class {
          async ankiGetCardId() { return ok("stable-card"); }
          async ankiGetCardType() { return ok(2); }
          async ankiGetCardInterval() { return ok(days); }
        };
      } else {
        globalThis.anki = { mutateNextCardStates() {} };
        globalThis.gvAdaptiveWordDesktop = { read: () => days };
      }
      globalThis.audioSources = [];
      globalThis.audioStops = 0;
      globalThis.Audio = class {
        play() {
          globalThis.audioSources.push(this.src);
          globalThis.finishTrack = () => this.onended?.();
          return Promise.resolve();
        }
        pause() { globalThis.audioStops++; }
        removeAttribute() {}
        load() {}
      };
    }, { days, android });
    const markup = autoplay ? adaptive : adaptive.replace(
      "const ADAPTIVE_WORD_AUTOPLAY = true;", "const ADAPTIVE_WORD_AUTOPLAY = false;",
    );
    await audioPage.route(base + "/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/_gv_adaptive_word_audio.json") {
        assert.equal(expected, "forward", "reverse must not even request the audio index");
        return route.fulfill({ contentType: "application/json", body: audioIndex });
      }
      if (assets.has(path)) return serveAsset(route, path);
      if (path.endsWith(".css")) return route.fulfill({
        contentType: "text/css",
        body: path === "/_gv_card-base.css" ? baseCss : path === "/_card-base-shared.css" ? sharedCss : "",
      });
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + markup });
    });
    await audioPage.goto(base);
    const audioCard = audioPage.locator(`[data-gv-adaptive-word][data-direction="${expected}"]`);
    await audioCard.waitFor();
    if (expected === "forward") {
      const replay = audioCard.locator("[data-gv-play-forward-audio]");
      await replay.waitFor();
      assert.deepEqual(await replay.locator("button").evaluateAll(els => els.map(el => el.getAttribute("aria-label"))), ["Play word", "Play sentence"]);
      for (const name of ["Play word", "Play sentence"]) {
        const button = replay.getByRole("button", { name });
        const style = await button.evaluate(node => ({
          text: node.textContent.trim(),
          background: getComputedStyle(node).backgroundColor,
          tapSize: node.getBoundingClientRect().width,
          iconSize: getComputedStyle(node, "::before").width,
        }));
        assert.deepEqual(style, { text: "", background: "rgba(0, 0, 0, 0)", tapSize: 44, iconSize: "18px" });
      }
      assert.deepEqual(await audioPage.evaluate(() => audioSources), autoplay ? ["./word.ogg"] : []);
      if (!autoplay) await audioPage.keyboard.press("9");
      await audioPage.evaluate(() => finishTrack());
      assert.deepEqual(await audioPage.evaluate(() => audioSources), ["./word.ogg", "./sentence.mp3"]);
      await replay.getByRole("button", { name: "Play word" }).click();
      await audioPage.evaluate(() => finishTrack());
      assert.deepEqual(await audioPage.evaluate(() => audioSources), ["./word.ogg", "./sentence.mp3", "./word.ogg"]);
      await replay.getByRole("button", { name: "Play sentence" }).click();
      await audioCard.evaluate(node => node.remove());
      await audioPage.waitForFunction(() => audioStops === 3);
      await audioPage.evaluate(() => finishTrack());
      assert.deepEqual(await audioPage.evaluate(() => audioSources),
        ["./word.ogg", "./sentence.mp3", "./word.ogg", "./sentence.mp3"]);
    } else {
      await audioPage.keyboard.press("9");
      assert.deepEqual(await audioPage.evaluate(() => audioSources), []);
      assert.equal(await audioCard.locator("[data-gv-play-forward-audio]").count(), 0);
    }
    await audioPage.close();
  }

  // Measure the real card layout before and after a deliberately delayed index.
  // The slot must have a stable height even when the index is missing.
  for (const [label, viewport, cardFields, groups, expectSlot] of [
    ["desktop two clips", { viewport: { width: 800, height: 600 } }, fields, clipGroups, 32],
    ["indexed pronunciation", { viewport: { width: 800, height: 600 } },
      { ...fields, word: fields.word + " [(word pronunciation)]" }, clipGroups, 32],
    ["touch two clips", devices["Pixel 7"], fields, clipGroups, 44],
    ["touch one clip", devices["Pixel 7"], { ...fields, word_audio: "" }, [clipGroups[0], []], 44],
    ["missing index entry", devices["Pixel 7"], fields, null, 44],
    ["no audio", devices["Pixel 7"], { ...fields, word_audio: "", de_1_audio: "" }, null, 0],
    ["native only", devices["Pixel 7"], { ...fields, meaning: "", meaning_2: "" }, null, 0],
  ]) {
    const layoutContext = await browser.newContext(viewport);
    const layoutPage = await layoutContext.newPage();
    let release;
    const mayReturn = new Promise(resolve => { release = resolve; });
    const requestsIndex = expectSlot > 0;
    let requested;
    const requestedIndex = new Promise(resolve => { requested = resolve; });
    let requests = 0;
    await layoutPage.addInitScript(() => {
      globalThis.anki = { mutateNextCardStates() {} };
      globalThis.gvAdaptiveWordDesktop = { read: () => 59 };
    });
    const key = createHash("sha256").update(JSON.stringify([
      cardFields.word, cardFields.de_1, cardFields.meaning,
      Boolean(cardFields.de_1_audio), Boolean(cardFields.word_audio),
    ])).digest("hex");
    await layoutPage.route(base + "/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/_gv_adaptive_word_audio.json") {
        requests++;
        requested();
        await mayReturn;
        return route.fulfill({ contentType: "application/json",
          body: JSON.stringify({ version: 1, entries: groups ? { [key]: groups } : {} }) });
      }
      if (assets.has(path)) return serveAsset(route, path);
      if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css",
        body: path === "/_gv_card-base.css" ? baseCss : path === "/_card-base-shared.css" ? sharedCss : "" });
      return route.fulfill({ contentType: "text/html; charset=utf-8",
        body: "<!doctype html>" + render(cardFields).replace(
          "const ADAPTIVE_WORD_AUTOPLAY = true;", "const ADAPTIVE_WORD_AUTOPLAY = false;") });
    });
    try {
      await layoutPage.goto(base);
      const card = layoutPage.locator('[data-gv-adaptive-word][data-direction="forward"]');
      await card.waitFor();
      if (requestsIndex) await requestedIndex;
      if (label === "indexed pronunciation") {
        assert.equal(await card.locator(".gv-word-header .tooltiptext").textContent(), "word pronunciation");
      }
      const slot = card.locator("[data-gv-play-forward-audio]");
      const contextLine = card.locator(".gv-contexts").first();
      const position = () => contextLine.evaluate(node => node.getBoundingClientRect().top);
      const before = await position();
      assert.equal(await slot.evaluate(node => node.getBoundingClientRect().height), expectSlot, label);
      assert.equal(await slot.getByRole("button").count(), 0, label + ": no controls before lookup");
      const response = requestsIndex && layoutPage.waitForResponse(r => r.url().endsWith("/_gv_adaptive_word_audio.json"));
      release();
      if (response) await (await response).finished();
      if (groups) {
        await slot.getByRole("button", { name: "Play sentence" }).waitFor();
        assert.equal(await slot.getByRole("button").count(), groups[1].length ? 2 : 1, label);
      } else {
        // Wait for the settled lookup or module initialization before inspecting.
        await layoutPage.waitForFunction(() => document.querySelector("[data-forward] #gv-data-cache")?.dataset.initialized);
        await layoutPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await slot.getByRole("button").count(), 0, label);
      }
      assert.equal(await slot.evaluate(node => node.getBoundingClientRect().height), expectSlot, label);
      assert.equal(await position(), before, label + ": sentence must not jump");
      assert.equal(requests, requestsIndex ? 1 : 0, label);
    } finally {
      release();
      await layoutContext.close();
    }
  }

  // A new/edited note absent from a successful index remains safely silent.
  // A refreshed media file must populate the current forward question without
  // a reviewer restart, including an editable header decoration not in the note.
  const recoveryPage = await context.newPage();
  const recoveryFields = { ...fields, word: "Bezeichnung",
    de_1: "Ich habe die Bezeichnung des Films vergessen.", meaning: "designation" };
  const recoveryKey = createHash("sha256").update(JSON.stringify([
    recoveryFields.word, recoveryFields.de_1, recoveryFields.meaning, true, true,
  ])).digest("hex");
  let recoveryReads = 0;
  let refreshed = false;
  await recoveryPage.clock.install();
  await recoveryPage.addInitScript(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => 59 };
    globalThis.recoveryAudio = [];
    globalThis.Audio = class {
      play() { recoveryAudio.push(this.src); return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
      load() {}
    };
  });
  const recoveryMarkup = render(recoveryFields).replace(
    '<header class="gv-word-header linkRender" data-gv-pronunciation>',
    '<header class="gv-word-header linkRender" data-gv-pronunciation><span>edit control</span>');
  await recoveryPage.route(base + "/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/_gv_adaptive_word_audio.json") {
      recoveryReads++;
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({
        version: 1, entries: refreshed ? { [recoveryKey]: clipGroups } : {},
      }) });
    }
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css",
      body: path === "/_gv_card-base.css" ? baseCss : "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + recoveryMarkup });
  });
  try {
    const initialRead = recoveryPage.waitForResponse(r => r.url().endsWith("/_gv_adaptive_word_audio.json"));
    await recoveryPage.goto(base);
    await (await initialRead).finished();
    const card = recoveryPage.locator('[data-gv-adaptive-word][data-direction="forward"]');
    await card.waitFor();
    await recoveryPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const slot = card.locator("[data-gv-play-forward-audio]");
    assert.equal(await slot.getByRole("button").count(), 0);
    assert.deepEqual(await recoveryPage.evaluate(() => recoveryAudio), []);
    await slot.getByRole("status").waitFor();
    assert.match(await slot.getByRole("status").textContent(), /Updating audio index/);
    refreshed = true;
    const recovered = recoveryPage.waitForResponse(r => r.url().endsWith("/_gv_adaptive_word_audio.json"));
    await recoveryPage.clock.fastForward(2000);
    await (await recovered).finished();
    await slot.getByRole("button", { name: "Play sentence" }).waitFor({ timeout: 1000 });
    assert.equal(await slot.getByRole("button").count(), 2);
    assert.equal(await slot.getByRole("status").count(), 0);
    assert.equal(recoveryReads, 2, "one bounded reload after the missing entry");
    assert.deepEqual(await recoveryPage.evaluate(() => recoveryAudio), [], "no delayed autoplay");
    await slot.getByRole("button", { name: "Play word" }).click();
    assert.deepEqual(await recoveryPage.evaluate(() => recoveryAudio), ["./word.ogg"]);
    await card.evaluate(node => node.remove());
    await recoveryPage.clock.fastForward(60000);
    assert.equal(recoveryReads, 2, "detached question must not keep refreshing");

    // Permanently absent entries remain silent, show a real warning only
    // after the full recovery budget, and never retry indefinitely.
    refreshed = false;
    recoveryReads = 0;
    await recoveryPage.reload();
    const pending = recoveryPage.getByRole("status");
    await pending.waitFor();
    for (const [i, delay] of [2000, 8000, 10000, 10000, 10000, 10000].entries()) {
      assert.match(await pending.textContent(), /Updating audio index/);
      const retry = recoveryPage.waitForResponse(r => r.url().endsWith("/_gv_adaptive_word_audio.json"));
      await recoveryPage.clock.fastForward(delay + 100);
      await (await retry).finished();
      await recoveryPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(recoveryReads, i + 2, "exactly one shared refresh per recovery step");
    }
    await recoveryPage.getByText("Audio unavailable · refresh index on Desktop").waitFor();
    assert.equal(await recoveryPage.getByRole("button", { name: "Play word" }).count(), 0);
    assert.deepEqual(await recoveryPage.evaluate(() => recoveryAudio), []);
    await recoveryPage.clock.fastForward(60000);
    assert.equal(recoveryReads, 7, "exhausted recovery cannot poll indefinitely");
  } finally { await recoveryPage.close(); }

  const guardedPage = await context.newPage();
  const componentCss = await read("../note_types/german_vocab/styles/card-components.css");
  await guardedPage.addInitScript(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => 60 };
  });
  await guardedPage.route(base + "/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css",
      body: path === "/_gv_card-components.css" ? componentCss : "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8",
      body: "<!doctype html>" + render({ ...fields, de_1: fields.de_1 + " [(guarded pronunciation)]" }) });
  });
  try {
    await guardedPage.goto(base);
    const reverse = guardedPage.locator('[data-gv-adaptive-word][data-direction="reverse"]');
    await reverse.waitFor();
    const guarded = reverse.locator("#contextShuffled .pronunciation-tooltip");
    assert.equal(await guarded.locator(".tooltiptext").textContent(), "guarded pronunciation");
    assert.equal(await guarded.evaluate(node => getComputedStyle(node).visibility), "hidden");
    await reverse.locator("#hintButton").evaluate((button, steps) => {
      for (let i = 0; i < steps && !button.disabled; i++) button.click();
    }, fields.word.length);
    assert.equal(await guarded.evaluate(node => getComputedStyle(node).visibility), "visible");
  } finally { await guardedPage.close(); }

  // An old question can disappear while the local asset is still loading.
  const detachedPage = await context.newPage();
  let resolveIndex;
  const indexRequested = new Promise(resolve => { resolveIndex = resolve; });
  let releaseIndex;
  const indexMayReturn = new Promise(resolve => { releaseIndex = resolve; });
  await detachedPage.addInitScript(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => 59 };
    globalThis.probe = 0;
    globalThis.Audio = class { play() { globalThis.probe++; return Promise.resolve(); } };
  });
  await detachedPage.route(base + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/_gv_adaptive_word_audio.json") {
      resolveIndex();
      await indexMayReturn;
      return route.fulfill({ contentType: "application/json", body: audioIndex });
    }
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
  });
  try {
    await detachedPage.goto(base);
    await indexRequested;
    await detachedPage.locator("[data-gv-adaptive-word]").evaluate(node => node.remove());
    const loaded = detachedPage.waitForResponse(response => response.url().endsWith("/_gv_adaptive_word_audio.json"));
    releaseIndex();
    await (await loaded).finished();
    assert.equal(await detachedPage.evaluate(() => probe), 0);
  } finally {
    releaseIndex();
    await detachedPage.close();
  }

  // null is the template-wide off switch, not zero days.
  const disabledPage = await context.newPage();
  let disabledReviewRequests = 0;
  await disabledPage.addInitScript(() => {
    globalThis.statsRead = 0;
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => { globalThis.statsRead++; return 226; } };
  });
  await disabledPage.route(base + "/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/_adaptiveReview.js") disabledReviewRequests++;
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8",
      body: "<!doctype html>" + adaptive.replace("const REVERSE_AFTER_DAYS = 60;", "const REVERSE_AFTER_DAYS = null;") });
  });
  await disabledPage.goto(base);
  const disabled = disabledPage.locator('[data-gv-adaptive-word][data-direction="forward"]');
  await disabled.waitFor();
  assert.equal(await disabled.locator(".gv-word-header").innerText(), fields.word);
  assert.equal(await disabledPage.evaluate(() => globalThis.statsRead), 0);
  assert.equal(disabledReviewRequests, 0, "disabled scheduling must not load the package");
  assert.equal(await disabled.locator(".gv-card--reverse").count(), 0);
  await disabledPage.close();

  // Missing reverse media must fall back while keeping the answer hidden.
  const brokenPage = await context.newPage();
  await brokenPage.addInitScript(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => 60 };
  });
  await brokenPage.route(base + "/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/_noteLinkRenderer.js") return route.abort();
    if (assets.has(path)) return serveAsset(route, path);
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + adaptive });
  });
  await brokenPage.goto(base);
  const fallback = brokenPage.locator('[data-gv-adaptive-word][data-direction="forward"]');
  await fallback.waitFor();
  assert.equal(await fallback.locator(".gv-word-header").innerText(), fields.word);
  assert.equal(await fallback.locator(".gv-card--reverse").count(), 0);
  await brokenPage.close();

  // Incomplete sync or a slow module must not strand the WORD front. A late
  // import cannot reverse a question after its original deadline.
  for (const slow of [false, true]) {
    const partial = await context.newPage();
    await partial.addInitScript(() => {
      globalThis.anki = { mutateNextCardStates() {} };
      globalThis.reviewReads = 0;
      globalThis.gvAdaptiveWordDesktop = { read: () => { reviewReads++; return 60; } };
    });
    await partial.route(base + "/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/_adaptiveReview.js") {
        if (!slow) return route.fulfill({ status:404 });
        await new Promise(resolve => setTimeout(resolve,1100));
      }
      if (assets.has(path)) return serveAsset(route,path);
      if (path.endsWith(".css")) return route.fulfill({ contentType:"text/css",body:"" });
      return route.fulfill({ contentType:"text/html; charset=utf-8",body:"<!doctype html>"+adaptive });
    });
    try {
      await partial.goto(base,{waitUntil:"domcontentloaded"});
      const card = partial.locator('[data-gv-adaptive-word][data-direction="forward"]');
      await card.waitFor();
      if (slow) await partial.waitForTimeout(500);
      assert.equal(await card.locator(".gv-word-header").innerText(),fields.word);
      assert.equal(await partial.evaluate(()=>reviewReads),0);
      assert.equal(await card.locator(".gv-card--reverse").count(),0);
    } finally { await partial.close(); }
  }

  await page.goto(base);
  await check("forward");
  assert.equal(standaloneScriptRequests, 0, "direction selection must not use the removed legacy WORD-only module");
  // A published bridge may still be waiting for this question's ticket.
  await page.goto(base);
  await page.evaluate(() => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis.gvAdaptiveWordDesktop = { read: () => null };
    setTimeout(() => { globalThis.gvAdaptiveWordDesktop.read = () => Promise.resolve(60); }, 100);
  });
  await check("reverse");
  await page.keyboard.press("8");
  // The key handler deliberately defers its reveal with setTimeout(0).
  await page.waitForFunction(() => [...document.querySelectorAll("#contextShuffled .blurred-rest")]
    .map(node => node.textContent).join("") === "ntgenstrahlen");
  assert.equal((await page.locator("#contextShuffled .blurred-rest").allTextContents()).join(""), "ntgenstrahlen");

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
  // The installed bridge already identified this question, but its state has
  // no review interval. Treat that as terminal rather than polling until timeout.
  await page.evaluate(() => {
    const bridge = globalThis.gvAdaptiveWordDesktop;
    const read = bridge.read;
    globalThis.terminalReads = 0;
    bridge.read = (root) => {
      globalThis.terminalReads++;
      return read.call(bridge, root);
    };
    queue("preview-without-interval");
    return respond("preview-without-interval", { filtered: { preview: {} } });
  });
  await check("forward");
  assert.equal(await page.evaluate(() => globalThis.terminalReads), 1,
    "an exact question that resolved without an interval must not be polled again");
  await page.goto(base);
  await page.evaluate(async () => {
    globalThis.anki = { mutateNextCardStates() {} };
    globalThis._showQuestion = () => {};
    const { install } = await import("./desktop-scheduling-fixture.js");
    install({ current: { filtered: { preview: {} } } });
    const bridge = globalThis.gvAdaptiveWordDesktop;
    const read = bridge.read;
    globalThis.bootstrapReads = 0;
    bridge.read = (root) => {
      globalThis.bootstrapReads++;
      return read.call(bridge, root);
    };
  });
  await check("forward");
  assert.equal(await page.evaluate(() => globalThis.bootstrapReads), 1,
    "an exact bootstrap result without an interval must not be polled again");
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
