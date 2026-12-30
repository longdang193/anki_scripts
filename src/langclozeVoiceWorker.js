/* Adapted from dkaraush/tinyasr web/index.html, pinned revision
 * c2e03f26442ab2e4b9e14c3919a85eede2f86d84 (Apache-2.0).
 * Modified for Langcloze: single-thread, German-only, one model, bounded live
 * session, live transcript preview, no file recognition. See third-party notices.
 * https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/web/index.html
 */
let x, memory, model = 0, session = 0, words = [], openWords = [], tail = [], samples = 0;
let sessionId = 0, lastPreview = "", pcmPointer = 0;
const MAX_SAMPLES = 16000 * 60;
const MAX_CHUNK_SAMPLES = 16384, PCM_BUFFER_BYTES = MAX_CHUNK_SAMPLES * 4;
const mem = () => new Uint8Array(memory.buffer);
const decoder = new TextDecoder(), encoder = new TextEncoder();
function readString(pointer) {
  if (!pointer) return "";
  const bytes = mem();
  let end = pointer;
  // Do not walk off a corrupt WASM return pointer.
  while (end < bytes.length && bytes[end]) end++;
  if (pointer >= bytes.length || end === bytes.length) throw Error("Invalid speech engine response");
  return decoder.decode(bytes.subarray(pointer, end));
}
function put(bytes) {
  const pointer = x.tinyasr_alloc(bytes.length);
  if (!pointer) throw Error("Speech engine allocation failed");
  mem().set(bytes, pointer);
  return [pointer, bytes.length];
}
const free = ([pointer, length]) => x.tinyasr_dealloc(pointer, length);
function loadModel(buf, vad) {
  const a = put(new Uint8Array(buf)), v = put(new Uint8Array(vad));
  const err = x.tinyasr_alloc(256);
  if (!err) throw Error("Speech engine allocation failed");
  try {
    mem()[err] = 0;
    const pointer = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
    if (!pointer) throw Error(readString(err) || "Could not load speech model");
    return pointer;
  } finally { free(a); free(v); x.tinyasr_dealloc(err, 256); }
}
function createSession() {
  const lang = put(encoder.encode("de\0")), err = x.tinyasr_alloc(512);
  if (!err) throw Error("Speech engine allocation failed");
  try {
    mem()[err] = 0;
    const pointer = x.tinyasr_session_new(model, lang[0], x.tinyasr_clock(), 1, 0, err, 512);
    if (!pointer) throw Error(readString(err) || "Could not start speech recognition");
    return pointer;
  } finally { free(lang); x.tinyasr_dealloc(err, 512); }
}
function consume(pointer) {
  const events = JSON.parse(readString(pointer));
  if (!Array.isArray(events)) throw Error("Invalid speech engine event");
  let changed = false;
  for (const event of events) {
    // Match the upstream streaming display: commits replace open hypotheses;
    // a final full-context pass can also replace committed words.
    if (event.type === "commit" || event.type === "replace") {
      changed = true;
      if (event.type === "commit") words.push(...event.words);
      else words = event.words.slice();
      openWords = []; tail = [];
    } else if (event.type === "partial") {
      changed = true;
      openWords = Array.isArray(event.open) ? event.open : [];
      tail = Array.isArray(event.tail) ? event.tail : [];
    }
  }
  if (words.length > 1024) throw Error("Transcription too long");
  return changed;
}
function renderWords(list) {
  return list.map((word, i) => (i && !word.join ? " " : "") + word.text).join("");
}
function preview() {
  const list = [...words, ...openWords, ...tail];
  // Preview is advisory. Malformed or oversized hypotheses must not prevent
  // final recognition; do not send unchanged text on every audio chunk.
  if (list.length > 1024 || list.some(word => typeof word?.text !== "string")) return;
  const transcript = renderWords(list);
  if (transcript === lastPreview) return;
  lastPreview = transcript;
  self.postMessage({ id: sessionId, type: "partial", transcript });
}
function push(chunk) {
  if (!session || !(chunk instanceof Float32Array) || chunk.length > MAX_CHUNK_SAMPLES ||
      samples + chunk.length > MAX_SAMPLES) throw Error("Invalid audio chunk");
  if (!chunk.length) return;
  samples += chunk.length;
  // The synchronous WASM push consumes the supplied range before returning.
  // Reuse a small per-session scratch buffer rather than allocate/free on
  // every 100 ms chunk. Read the current memory buffer in case WASM grew it.
  if (!pcmPointer) pcmPointer = x.tinyasr_alloc(PCM_BUFFER_BYTES);
  if (!pcmPointer) throw Error("Speech engine allocation failed");
  new Float32Array(memory.buffer, pcmPointer, chunk.length).set(chunk);
  // Most PCM chunks have no recognition events. No state change means
  // there is no new transcript to assemble, validate, or compare.
  if (consume(x.tinyasr_session_push(session, pcmPointer, chunk.length))) preview();
}
function dropSession() {
  if (session) x.tinyasr_session_free(session);
  if (pcmPointer) x.tinyasr_dealloc(pcmPointer, PCM_BUFFER_BYTES);
  pcmPointer = 0;
  session = 0; words = []; openWords = []; tail = []; samples = 0;
  sessionId = 0; lastPreview = "";
}

self.onmessage = ({ data: m }) => {
  try {
    if (m.type === "init" && !x) {
      // The Anki WebViews are not cross-origin isolated. Threaded WASM
      // would require a service worker or special server headers.
      x = new WebAssembly.Instance(new WebAssembly.Module(m.wasm),
        { env: { now: () => performance.now() / 1000 } }).exports;
      memory = x.memory;
      model = loadModel(m.model, m.vad);
      self.postMessage({ id: m.id, type: "ready", restart: true });
    } else if (model && ((m.type === "start" && !session) || (m.type === "restart" && session))) {
      // Retry discards the old session, never finalizes it. All older audio
      // messages precede this command on the same Worker message channel.
      dropSession();
      session = createSession();
      sessionId = m.id;
      self.postMessage({ id: m.id, type: "started" });
    } else if (m.type === "audio" && session) {
      push(m.chunk);
    } else if (m.type === "stop" && session) {
      let transcript;
      try {
        consume(x.tinyasr_session_finish(session));
        if (words.some(word => typeof word?.text !== "string")) throw Error("Invalid recognized words");
        transcript = renderWords(words);
      } finally { dropSession(); }
      self.postMessage({ id: m.id, type: "final", transcript });
    } else {
      throw Error("Invalid speech engine state");
    }
  } catch (error) {
    try { if (x) dropSession(); } catch { /* worker will be discarded */ }
    self.postMessage({ type: "error", message: String(error?.message || error) });
  }
};
