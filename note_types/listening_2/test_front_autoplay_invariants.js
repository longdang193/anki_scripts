const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const templatePath = path.join(__dirname, "1-front.html");
const template = fs.readFileSync(templatePath, "utf8");

const firstAwaitIndex = template.indexOf("await ");
const hookRegistrationIndex = template.indexOf(
  "if (globalThis.onShownHook && typeof globalThis.onShownHook.push === 'function') {",
);

assert.notStrictEqual(firstAwaitIndex, -1, "expected async work in front template");
assert.notStrictEqual(hookRegistrationIndex, -1, "expected onShownHook registration in front template");
assert.ok(
  hookRegistrationIndex < firstAwaitIndex,
  "autoplay hook must be registered before first await or Anki can fire onShownHook too early",
);

assert.match(
  template,
  /<input type="checkbox" id="autoStopToggle">\s*<span class="slider"><\/span>[\s\S]*?<span id="autoStopLabel"[^>]*>Off<\/span>/,
  "unchecked auto-stop toggle must render an Off label in source markup",
);

assert.ok(
  !template.includes("import('./_blurReveal.js')"),
  "listening_2 front should use lightweight local masking instead of blurReveal import",
);

assert.ok(
  template.includes("function scrollCurrentSentenceIntoView()"),
  "listening_2 front should define sentence auto-scroll helper",
);

assert.ok(
  template.includes("group.div.scrollIntoView"),
  "listening_2 front should scroll active sentence into view",
);

assert.ok(
  template.includes("scrollCurrentSentenceIntoView();"),
  "listening_2 front should trigger sentence auto-scroll when highlight changes",
);

assert.ok(
  template.includes("var toggleDefaults = {"),
  "listening_2 front should define centralized toggle defaults",
);

assert.ok(
  template.includes("clickToRead: true") &&
    template.includes("autoStop: false") &&
    template.includes("showConcealedWords: true"),
  "listening_2 front toggle defaults should live in one object",
);

assert.ok(
  template.includes("toggleSwitch.checked = toggleDefaults.clickToRead;") &&
    template.includes("autoStopToggle.checked = toggleDefaults.autoStop;") &&
    template.includes("concealToggle.checked = toggleDefaults.showConcealedWords;"),
  "listening_2 front should initialize toggles from centralized defaults",
);

assert.ok(
  template.includes('<input type="checkbox" id="audioToggle">'),
  "listening_2 front audio toggle markup should not hardcode checked state",
);

console.log("listening_2 front autoplay invariants OK");
