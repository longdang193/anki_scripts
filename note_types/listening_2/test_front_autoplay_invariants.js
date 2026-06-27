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

console.log("listening_2 front autoplay invariants OK");
