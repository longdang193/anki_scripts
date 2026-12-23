import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Map(await Promise.all([
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
].map(async ([name, file]) => [name, await fs.readFile(new URL(file, import.meta.url), "utf8")])));

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("https://hint.test/**", route => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: '<main id="context"></main><button id="hint">Hint</button>' });
    return route.fulfill({ contentType: "text/javascript", body: assets.get(name) || "" });
  });
  await page.goto("https://hint.test/");
  const showAll = await page.evaluate(async () => {
    const { initHintReveal } = await import("/_gv_hintReveal.js");
    const context = document.querySelector("#context");
    context.innerHTML = '<details open><summary>Usage</summary><a href="#usage">Wort</a> ' +
      Array.from({ length: 20 }, (_, i) => '<span class="pronunciation-tooltip" data-i="' + i + '"><span>Wort pronunciation</span></span>').join(" ") +
      ' <button id="control">Continue</button><input value="typed"></details>';
    const details = context.querySelector("details");
    const link = context.querySelector("a");
    const control = context.querySelector("#control");
    const input = context.querySelector("input");
    input.value = "unsaved draft";
    let clicks = 0;
    control.addEventListener("click", () => clicks++);
    const tooltips = [...context.querySelectorAll(".pronunciation-tooltip")];
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
    let reparses = 0;
    Object.defineProperty(Element.prototype, "innerHTML", {
      ...desc, set(value) { if (this === context) reparses++; desc.set.call(this, value); }
    });
    try {
      const cleanup = await initHintReveal({ content: "#context", hideTargetValues: ["Wort"], mode: "show-all", keyboardKey: null });
      context.querySelector("#control").click();
      const concealed = [...context.querySelectorAll(".hint-reveal-concealed")].map(x => x.textContent);
      const result = {
        reparses, clicks, concealedCount: concealed.length,
        details: context.querySelector("details") === details,
        link: context.querySelector("a") === link,
        input: context.querySelector("input") === input && input.value === "unsaved draft",
        tooltips: tooltips.every((node, i) => context.querySelector('[data-i="' + i + '"]') === node),
        tooltipText: tooltips.every(node => node.textContent === "Wort pronunciation")
      };
      cleanup?.();
      return result;
    } finally { Object.defineProperty(Element.prototype, "innerHTML", desc); }
  });
  const progressive = await page.evaluate(async () => {
    const { initHintReveal } = await import("/_gv_hintReveal.js");
    const context = document.querySelector("#context");
    context.innerHTML = '<span id="short">an</span> <b id="first">auf</b><i id="second">heben</i> <span id="long">unverzichtbar</span>';
    const cleanup = await initHintReveal({ content: "#context", mode: "progressive", excludeWords: new Set(), keyboardKey: null, button: "#hint" });
    const button = document.querySelector("#hint");
    const original = Element.prototype.replaceChildren;
    let rebuilds = 0;
    Element.prototype.replaceChildren = function (...args) {
      if (this.classList.contains("exp-word")) rebuilds++;
      return original.apply(this, args);
    };
    try {
      const short = context.querySelector("#short .exp-word");
      const second = context.querySelector("#second .exp-word");
      const untouched = second.firstChild;
      button.click();
      const stableUnreachedPiece = second.firstChild === untouched;
      const manualUnreached = second.querySelector(".blurred-rest:last-child");
      manualUnreached.click();
      button.click();
      const manualResetUnchanged = manualUnreached !== second.querySelector(".blurred-rest:last-child") &&
        second.querySelector(".blurred-rest:last-child").textContent === "n";
      const completed = short.firstChild;
      button.click();
      const stableCompleted = short.firstChild === completed;
      const hidden = () => [...context.querySelectorAll(".blurred-rest")].map(x=>x.textContent).join("");
      const afterThree = hidden();
      // Existing click behavior: manually revealed later character is reset
      // when the next global step redraws an otherwise unchanged piece.
      const last = second.querySelector(".blurred-rest:last-child");
      last.click();
      button.click();
      const manualResets = last !== second.querySelector(".blurred-rest:last-child") &&
        second.querySelector(".blurred-rest:last-child").textContent === "n";
      for (let i=0; i<10; i++) button.click();
      return { stableUnreachedPiece, stableCompleted, afterThree, manualResetUnchanged, manualResets, finalHidden: hidden(), rebuilds, disabled: button.disabled,
        text: context.textContent };
    } finally { Element.prototype.replaceChildren = original; cleanup?.(); }
  });
  console.log(JSON.stringify({ showAll, progressive }));
  assert.equal(showAll.reparses, 0, "show-all must not serialize and reparse a subtree per tooltip");
  assert.equal(showAll.clicks, 1, "preserve existing event listeners");
  assert.equal(showAll.concealedCount, 1, "only the visible target is hidden");
  for (const key of ["details", "link", "input", "tooltips", "tooltipText"]) assert.equal(showAll[key], true, key);
  assert.equal(progressive.stableUnreachedPiece, true, "unreached inline piece stays mounted");
  assert.equal(progressive.stableCompleted, true, "completed short word stays mounted");
  assert.equal(progressive.afterThree, "hebenerzichtbar", "same letters hidden after three increments");
  assert.equal(progressive.manualResetUnchanged, true, "manually revealed character in an unchanged piece resets on the next step");
  assert.equal(progressive.manualResets, true, "preserve legacy manual-click behavior");
  assert.equal(progressive.finalHidden, "");
  assert.equal(progressive.disabled, true);
  assert.equal(progressive.text, "an aufheben unverzichtbar");
  assert.ok(progressive.rebuilds < 30, "avoid rebuilding completed/unreached pieces on each shortcut");
} finally {
  await browser.close();
}
console.log("Hint reveal retains existing DOM and skips unchanged pieces");
