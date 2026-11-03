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
assert.match(player, /const nextMarkBtn\s*=\s*\$\("nextMarkButton"\)/,
  "the player must bind a forward-mark button");
assert.match(player, /on\(nextMarkBtn,\s*"click",\s*jumpNextMark\)/,
  "the forward-mark button must trigger timestamp navigation");
assert.match(player, /playPause: "k"/,
  "Play\/Pause must remain bound to K");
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
  assert.doesNotMatch(template, /Play\/Pause \(j\)/,
    `${path.relative(rootDir, templatePath)} must advertise K for Play/Pause`);
  assert.match(template, /id="nextMarkButton"/,
    `${path.relative(rootDir, templatePath)} must expose forward mark navigation`);
  if (templatePath.includes(`${path.sep}note_types${path.sep}TF${path.sep}`)) {
    assert.match(template, /timeMarks:\s*'\{\{time_marks\}\}'/,
      `${path.relative(rootDir, templatePath)} must pass time_marks to initPlayer`);
  }
}

console.log("WaveSurfer player contract tests passed");
