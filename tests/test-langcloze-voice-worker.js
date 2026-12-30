import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

// Test the streaming event reducer separately from the optional WASM model.
// Feed the exact event shapes used by the pinned TinyASR web demo.
const messages = [];
const context = vm.createContext({
  TextDecoder, TextEncoder, self: { postMessage: m => messages.push(m) }
});
vm.runInContext(await fs.readFile(new URL("../src/langclozeVoiceWorker.js", import.meta.url), "utf8"), context);
vm.runInContext('readString = value => value; sessionId = 42;', context);
function send(events) {
  context.events = JSON.stringify(events);
  vm.runInContext("consume(events); preview()", context);
}
const w = (text, join = false) => ({ text, join });
const partial = (open, tail) => ({ type: "partial", open, tail });
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.at(-1).transcript, "Ein Vor");
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.length, 1, "identical preview is not emitted again");
send([partial([w("Ein")], [w("Vorteil")])]);
assert.equal(messages.at(-1).transcript, "Ein Vorteil");
send([{ type: "commit", words: [w("Ein"), w("Vorteil")] }, partial([w("ist")], [w("gut")])]);
assert.equal(messages.at(-1).transcript, "Ein Vorteil ist gut");
send([{ type: "replace", words: [w("Das"), w("ist"), w("gut"), w(".", true)] }]);
assert.equal(messages.at(-1).transcript, "Das ist gut.");
assert.equal(messages.at(-1).id, 42);
assert.equal(vm.runInContext("renderWords(words)", context), "Das ist gut.");
send([partial([], [{text: null}])]);
assert.equal(messages.at(-1).transcript, "Das ist gut.", "malformed advisory data ignored");
vm.runInContext("dropSession(); sessionId = 44", context);
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.at(-1).transcript, "Ein Vor");
assert.equal(messages.at(-1).id, 44);
assert.equal(vm.runInContext("renderWords(words)", context), "", "uncommitted preview cannot enter final transcript");
console.log("Langcloze worker preview: partial corrections, commit/replace, deduplication, malformed data, session reset and final isolation passed.");
