import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const playerPath = path.join(rootDir, "packages", "wavesurfer_anki", "src", "_player.js");
const player = fs.readFileSync(playerPath, "utf8");

assert.match(player, /function parseMarkList\(raw\)/,
  "the player must parse shared timestamp mark fields");
assert.match(player, /const timeMarksRequested = parseMarkList\(userCfg\.timeMarks\)/,
  "initPlayer must consume the timeMarks config value");
assert.match(player, /const stopMarksRequested = \[\.\.\.new Set\(\[\.\.\.pauseMarksRequested, \.\.\.timeMarksRequested\]\)\]/,
  "time marks must participate in stop-at-mark scheduling");
assert.match(player, /const ENABLE_PAUSE_MARKS = stopMarksRequested\.length > 0/,
  "the pause scheduler must activate for time marks");
assert.match(player, /const timeStart\s+= Number\.isNaN\(tStart01\) \? 0/,
  "an empty time_start must default to the beginning of the audio");
assert.match(player, /const timeEndRaw\s+= .*: null/,
  "an empty time_end must leave the end at the audio duration");
assert.match(player, /function navigationMarks\(\)/,
  "the player must centralize timestamp navigation fallback behavior");
assert.match(player, /return end > start \? \[start, end\] : \[start\]/,
  "empty time_marks must navigate between the region start and end");
assert.doesNotMatch(player, /if \(!S\.timeMarks\.length\) \{ skipBy\(\+0\.5\); return; \}/,
  "empty time_marks must not degrade to arbitrary half-second jumps");
assert.match(player, /function jumpNextMark\(\)/,
  "the player must expose forward timestamp navigation");
assert.doesNotMatch(player, /nextMarkButton/,
  "the player must not own a removed Next Mark media-bar button");
assert.match(player, /playPause: "k"/,
  "Play\/Pause must remain bound to K");
assert.match(player, /const playPauseKeys = new Set\(\[keyboard\.playPause, "7"\]\)/,
  "Play\/Pause must retain K as primary and include 7 as an alias");
assert.match(player, /else if \(playPauseKeys\.has\(key\) \|\| isNumericPlayPause\) \{/,
  "Play\/Pause must respond to configured keys and physical 7 key codes");
assert.match(player, /e\.stopImmediatePropagation\(\);\s+playPause\(\);/,
  "Play\/Pause must stop competing handlers after claiming its shortcut");
assert.match(player, /const playPauseKeyCodes = new Set\(\["Digit7", "Numpad7"\]\)/,
  "Play/Pause must recognize top-row and numpad 7 key codes");
assert.match(player, /const playPauseKeyNumbers = new Set\(\[55, 103\]\)/,
  "Play/Pause must recognize legacy top-row and numpad 7 key codes");
assert.match(player, /playPauseKeyNumbers\.has\(e\.keyCode\) \|\| playPauseKeyNumbers\.has\(e\.which\)/,
  "Play/Pause must recognize numeric keyCode and which values from embedded reviewers");
assert.match(player, /window\.addEventListener\("keydown", keyHandler, \{ passive: false, capture: true \}\)/,
  "WaveSurfer shortcuts must run at window capture to avoid reviewer conflicts");
assert.match(player, /window\.addEventListener\("keyup", keyHandler, \{ passive: false, capture: true \}\)/,
  "WaveSurfer must recover numeric shortcuts when reviewer code consumes keydown");
assert.match(player, /else if \(key === keyboard\.skipForward\) \{ e\.preventDefault\(\); jumpNextMark\(\); \}/,
  "the forward navigation key must use timestamp marks");

const noteTypesDir = path.join(rootDir, "note_types");
const sharedPlayerTemplates = [];

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(entryPath);
    else if (entry.name.endsWith(".html")) {
      const template = fs.readFileSync(entryPath, "utf8");
      if (template.includes("import initPlayer")) sharedPlayerTemplates.push([entryPath, template]);
    }
  }
}

visit(noteTypesDir);
assert.ok(sharedPlayerTemplates.length > 0, "expected shared player templates");
for (const [templatePath, template] of sharedPlayerTemplates) {
  const playPauseLabel = template.match(/Play\/Pause \(([^)]+)\)/)?.[1];
  if (playPauseLabel === "j") {
    assert.match(template, /playPause:\s*["']j["']/,
      `${path.relative(rootDir, templatePath)} must keep its explicit J shortcut`);
  } else {
    assert.equal(playPauseLabel, "k",
      `${path.relative(rootDir, templatePath)} must advertise its shared K shortcut`);
  }
  assert.doesNotMatch(template, /id="nextMarkButton"/,
    `${path.relative(rootDir, templatePath)} must omit the removed Next Mark media-bar button`);
  if (templatePath.includes(`${path.sep}note_types${path.sep}TF${path.sep}`)) {
    assert.match(template, /timeMarks:\s*'\{\{time_marks\}\}'/,
      `${path.relative(rootDir, templatePath)} must pass time_marks to initPlayer`);
  }
}

console.log("WaveSurfer player contract tests passed");
