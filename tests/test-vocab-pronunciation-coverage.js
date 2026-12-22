import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { templates } = JSON.parse(read("tools/note-type-config.json")).note_types.vocab_german_v3;
for (const card of templates) {
  for (const side of ["front_template", "back_template"]) {
    const source = read("note_types/german_vocab/" + card[side]);
    assert.match(source, /data-gv-pronunciation(?:\s|>)/, card[side]);
    assert.match(source, /wrapPronunciations\(/, card[side]);
    for (const match of source.matchAll(/<[^>]+data-gv-pronunciation[^>]*>/g)) {
      assert.doesNotMatch(match[0], /data-key=|id="(?:gv-data-cache|basicForm|differentForms|hide-data)"|display:\s*none/, card[side]);
    }
  }
}
const audio = read("src/adaptiveWordAudio.js");
assert.match(audio, /tooltip\.replaceWith\(tooltip\.dataset\.pronunciationSource\)/);
console.log("VOCAB pronunciation roots verified on all 20 card sides");
