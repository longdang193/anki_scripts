const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const templatePath = path.join(__dirname, "2-back.html");
const template = fs.readFileSync(templatePath, "utf8");

assert.match(
  template,
  /<div id="answer"[\s\S]*?<div id="playerContainer">/,
  "listening_2 back should place answer anchor before player so Anki jump does not skip transcript",
);

assert.ok(
  template.includes("function scrollCurrentSentenceIntoView()"),
  "listening_2 back should define sentence auto-scroll helper",
);

assert.ok(
  template.includes("scrollCurrentSentenceIntoView();"),
  "listening_2 back should trigger sentence auto-scroll when highlight changes",
);

assert.ok(
  template.includes("var toggleDefaults = {"),
  "listening_2 back should define centralized toggle defaults",
);

assert.ok(
  template.includes("clickToRead: true") && template.includes("autoStop: false"),
  "listening_2 back toggle defaults should live in one object",
);

assert.ok(
  template.includes("toggleSwitch.checked = toggleDefaults.clickToRead;") &&
    template.includes("autoStopToggle.checked = toggleDefaults.autoStop;"),
  "listening_2 back should initialize toggles from centralized defaults",
);

assert.ok(
  template.includes('<input type="checkbox" id="audioToggle">'),
  "listening_2 back audio toggle markup should not hardcode checked state",
);

console.log("listening_2 back template invariants OK");
