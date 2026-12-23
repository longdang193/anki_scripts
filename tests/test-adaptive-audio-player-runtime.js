import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { chromium, devices } from "playwright";

// Real HTMLAudioElement (not a mock); count creations and observe native
// media events through the same local indexed-audio entry point as the card.
const source = fs.readFileSync(new URL("../src/adaptiveWordAudio.js", import.meta.url), "utf8");
const key = createHash("sha256").update(JSON.stringify(["Test", "Example", "Meaning", true, true])).digest("hex");
const index = (missing = false) => JSON.stringify({ version: 1, entries: { [key]: [missing ? ["missing.wav", "sentence.wav"] : ["sentence.wav"], ["word.wav"]] } });
const root = `<section data-gv-adaptive-word data-direction="forward">
  <div data-forward><header class="gv-word-header">Test</header><div id="contextShuffled">Example</div></div>
  <template data-reverse><div id="meaning">Meaning</div></template>
  <div data-gv-play-forward-audio data-sentence-audio="1" data-word-audio="1">
    <button data-gv-audio-group="sentence" hidden>Sentence</button>
    <button data-gv-audio-group="word" hidden>Word</button>
  </div>
</section>`;
function wav(seconds) {
  const n = Math.round(seconds * 8000), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF"); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
const origin = "https://audio-lifecycle.test";
async function serveFixture(page, missing = false) {
  await page.route(origin + "/**", r => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/audio.js") return r.fulfill({ contentType: "text/javascript", body: source });
    if (p === "/_gv_adaptive_word_audio.json") return r.fulfill({ contentType: "application/json", body: index(missing) });
    if (p === "/missing.wav") return r.fulfill({ status: 404, body: "not found" });
    if (p.endsWith(".wav")) return r.fulfill({ contentType: "audio/wav", body: wav(p === "/word.wav" || missing ? 0.1 : 0.4) });
    return r.fulfill({ contentType: "text/html", body: root + '<script type="module">import { initAdaptiveWordAudio } from "./audio.js"; await initAdaptiveWordAudio(document.querySelector("section"), {autoplay:false});</script>' });
  });
}
const browser = await chromium.launch();
const results = [];
try {
  for (const [label, opts] of [["desktop", {}], ["mobile", devices["Pixel 7"]]]) {
    const context = await browser.newContext(opts);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await context.addInitScript(() => {
      const NativeAudio = Audio;
      globalThis.players = [];
      globalThis.played = [];
      globalThis.completed = [];
      globalThis.Audio = function (...args) {
        const audio = new NativeAudio(...args);
        players.push(audio);
        audio.addEventListener("playing", () => played.push(new URL(audio.currentSrc).pathname));
        audio.addEventListener("ended", () => completed.push(new URL(audio.currentSrc).pathname));
        return audio;
      };
    });
    await serveFixture(page);
    await page.goto(origin);
    await page.getByRole("button", { name: "Word" }).waitFor();
    assert.equal(await page.evaluate(() => players.length), 0, "silent initialization should not allocate a player");
    const expected = [];
    for (let i = 0; i < 6; i++) {
      await page.getByRole("button", { name: "Word" }).click();
      expected.push("/word.wav");
      await page.waitForFunction(count => completed.length === count, expected.length);
    }
    await page.keyboard.press("9");
    expected.push("/sentence.wav", "/word.wav");
    await page.waitForFunction(count => completed.length === count, expected.length);
    assert.deepEqual(await page.evaluate(() => completed), expected, "all clips must finish in order");
    const idle = await page.evaluate(() => ({ created: players.length, retainedSources: players.filter(a => a.hasAttribute("src")).length }));
    await page.getByRole("button", { name: "Sentence" }).click();
    await page.waitForFunction(() => played.at(-1) === "/sentence.wav");
    await page.getByRole("button", { name: "Word" }).click();
    expected.push("/word.wav");
    await page.waitForFunction(count => completed.length === count, expected.length);
    assert.deepEqual(await page.evaluate(() => completed), expected, "interrupt must replace the current playlist, not enqueue an old clip");
    await page.getByRole("button", { name: "Sentence" }).click();
    await page.waitForFunction(() => played.at(-1) === "/sentence.wav");
    await page.locator("section").evaluate(el => el.remove());
    await page.waitForFunction(() => players.every(a => a.paused && !a.hasAttribute("src")));
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => completed), expected, "detached cards must stop playback");
    assert.deepEqual(errors, []);
    results.push({ label, ...idle, totalCreated: await page.evaluate(() => players.length) });
    // Replacing a question in the same reviewer must create a new player,
    // not keep the detached card's listeners or media source.
    await page.evaluate(async markup => {
      document.body.insertAdjacentHTML("beforeend", markup);
      const { initAdaptiveWordAudio } = await import("./audio.js");
      await initAdaptiveWordAudio(document.querySelector("section"), { autoplay: false });
    }, root);
    await page.getByRole("button", { name: "Word" }).click();
    await page.waitForFunction(count => completed.length === count, expected.length + 1);
    assert.equal(await page.evaluate(() => players.length), 2);
    assert.deepEqual(await page.evaluate(() => completed), [...expected, "/word.wav"]);
    assert.equal(await page.evaluate(() => players[0].hasAttribute("src")), false);
    // A native media error must skip only its own clip.
    const failurePage = await context.newPage();
    await serveFixture(failurePage, true);
    await failurePage.goto(origin);
    await failurePage.getByRole("button", { name: "Sentence" }).click();
    await failurePage.waitForFunction(() => completed.includes("/sentence.wav"));
    assert.deepEqual(await failurePage.evaluate(() => completed), ["/sentence.wav"]);
    assert.equal(await failurePage.evaluate(() => players.length), 1);
    assert.equal(await failurePage.evaluate(() => players[0].hasAttribute("src")), false);
    await context.close();
  }
  // Simulate a delayed play rejection and callback from a superseded request.
  // Native load() clears queued media events, but promise callbacks can settle
  // after a newer playback request has started on the same player.
  const racePage = await browser.newPage();
  await racePage.addInitScript(() => {
    globalThis.calls = [];
    globalThis.Audio = class {
      constructor() { globalThis.testPlayer = this; }
      play() {
        return new Promise((resolve, reject) => calls.push({ src: this.src, resolve, reject, advance: this.onended }));
      }
      pause() {}
      load() {}
      removeAttribute(name) { if (name === "src") delete this.src; }
    };
  });
  await serveFixture(racePage);
  await racePage.goto(origin);
  await racePage.getByRole("button", { name: "Sentence" }).click();
  await racePage.getByRole("button", { name: "Word" }).click();
  await racePage.evaluate(async () => {
    calls[0].reject(new DOMException("old play denied", "NotAllowedError"));
    calls[0].advance();
    await Promise.resolve();
  });
  assert.equal(await racePage.evaluate(() => testPlayer.src), "./word.wav");
  await racePage.evaluate(() => calls[1].reject(new DOMException("gesture required", "NotAllowedError")));
  await racePage.waitForFunction(() => testPlayer.src === undefined);
  await racePage.getByRole("button", { name: "Word" }).click();
  await racePage.evaluate(() => { calls[2].resolve(); calls[2].advance(); });
  await racePage.waitForFunction(() => testPlayer.src === undefined);
  assert.deepEqual(await racePage.evaluate(() => calls.map(call => call.src)), ["./sentence.wav", "./word.wav", "./word.wav"]);
  await racePage.close();
  console.log(JSON.stringify(results));
  for (const result of results) {
    assert.equal(result.created, 1, result.label + ": one player for all replays");
    assert.equal(result.retainedSources, 0, result.label + ": completed playlist releases source");
    assert.equal(result.totalCreated, 1, result.label + ": reuse after interrupt and completion");
  }
} finally { await browser.close(); }
