import { collectSpeechAnswer, revealSpokenWords } from "./_langclozeSpeechAlignment.js";

// Optional, local-only recognition. The downloaded model is shared only inside
// this WebView module context; no recording or transcript is persisted.
const MAX_DURATION_MS = 60_000, MAX_SAMPLES = 16000 * 60;
const VISIBILITY_CHECK_MS = 200;
let resident = null, activeController = null;
const CANCELLED = "Speech recording cancelled";
const aborted = () => new DOMException(CANCELLED, "AbortError");
function requireActive(signal) { if (signal.aborted) throw aborted(); }
const file = name => new URL(name, import.meta.url);
// Keep diagnostics actionable without displaying arbitrary engine strings,
// paths, card text, audio or transcripts.
function staged(error, stage) {
  const tagged = new Error(error?.message || "Speech operation failed");
  tagged.name = error?.name || "Error";
  tagged.voiceStage = stage;
  return tagged;
}
async function readAsset(name, signal, gzip = false) {
  let response;
  try { response = await fetch(file(name), { signal }); }
  catch (error) { throw staged(error, "model-fetch"); }
  if (!response.ok) throw Error("Speech assets missing. Install/sync the optional German speech model.");
  try {
    if (!gzip) return await response.arrayBuffer();
    const stream = response.body?.pipeThrough(new DecompressionStream("gzip"));
    if (!stream) throw Error("This reviewer cannot decompress speech assets.");
    return await new Response(stream).arrayBuffer();
  } catch (error) { throw staged(error, "model-read"); }
}

class SpeechEngine {
  constructor(worker) {
    this.worker = worker;
    this.alive = true;
    this.id = 0;
    this.pending = null;
    worker.onmessage = ({ data }) => {
      if (!this.alive) return;
      if (data.type === "error") { this.fail(Error(data.message || "Speech engine error")); return; }
      if (data.type === "partial") {
        this.onPartial?.(data);
        return;
      }
      const pending = this.pending;
      if (pending && data.id === pending.id && data.type === pending.expected) {
        this.pending = null;
        clearTimeout(pending.timer);
        pending.resolve(data);
      }
    };
    worker.onerror = event => this.fail(Error(event.message || "Speech worker failed"));
    worker.onmessageerror = () => this.fail(Error("Speech worker message failed"));
  }
  request(type, expected, data = {}, transfer = [], timeout = 60_000) {
    if (!this.alive || this.pending) return Promise.reject(Error("Speech engine not ready"));
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => this.fail(Error("Speech processing timed out")), timeout);
      this.pending = { id, expected, timer, resolve, reject };
      try { this.worker.postMessage({ ...data, id, type }, transfer); }
      catch (error) { this.fail(error); }
    });
  }
  audio(chunk) {
    if (!this.alive) return;
    try { this.worker.postMessage({ type: "audio", chunk }, [chunk.buffer]); }
    catch (error) { this.fail(error); }
  }
  fail(error) {
    if (!this.alive) return;
    const notify = this.onError;
    this.close(error);
    notify?.(error);
  }
  close(error = aborted()) {
    if (!this.alive) return;
    this.alive = false;
    this.worker.terminate();
    if (resident === this) resident = null;
    this.onError = null;
    this.onPartial = null;
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(error);
      this.pending = null;
    }
  }
}

async function getEngine(signal) {
  if (resident?.alive) return resident;
  const [source, wasm, vad, model] = await Promise.all([
    readAsset("_langclozeVoiceWorker.js", signal),
    readAsset("_langcloze-tinyasr.wasm", signal),
    readAsset("_langcloze-tinyasr-vad.onnx.gz", signal, true),
    readAsset("_langcloze-tinyasr-fr-de.tzf.gz", signal, true),
  ]);
  requireActive(signal);
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  let engine;
  const cancel = () => engine?.close();
  try {
    engine = new SpeechEngine(new Worker(url));
    signal.addEventListener("abort", cancel, { once: true });
    const ready = await engine.request("init", "ready", { wasm, vad, model }, [wasm, vad, model], 60_000);
    // The controller and Worker may arrive in different media-sync passes.
    engine.supportsRestart = ready.restart === true;
    requireActive(signal);
    resident = engine;
    return engine;
  } catch (error) {
    engine?.close(error);
    throw staged(error, "engine-init");
  } finally {
    signal.removeEventListener("abort", cancel);
    URL.revokeObjectURL(url);
  }
}

/* Resampling adapted from TinyASR's web openMic implementation (Apache-2.0),
 * revision c2e03f26442ab2e4b9e14c3919a85eede2f86d84. Modified to flush the
 * last buffered samples on stop and to avoid recording after the stop command.
 * Keep the device's sample rate, resampling to exact 16 kHz in short chunks.
 */
const WORKLET = `
class LangclozeMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = sampleRate / 16000; this.t = 0; this.p = 0; this.q = 0;
    this.filtered = new Float32Array(128);
    this.o = new Float32Array(2048); this.count = 0;
    // Permission/model setup can take seconds. Do not accumulate or transfer
    // audio until the main controller has an acknowledged recognition session.
    this.active = false;
    this.port.onmessage = e => {
      if (e.data === "flush") {
        this.active = false;
        this.flush();
        this.port.postMessage("flushed");
      } else if (e.data === "discard") {
        // Pause and erase buffered audio, including resampler history.
        this.active = false;
        this.count = 0; this.o.fill(0); this.filtered.fill(0);
        this.t = 0; this.p = 0; this.q = 0;
        this.port.postMessage("discarded");
      } else if (e.data === "resume") {
        this.active = true;
      }
    };
  }
  flush() {
    if (!this.count) return;
    // Transfer only the populated samples; the working buffer stays local.
    const chunk = this.o.slice(0, this.count);
    this.count = 0;
    this.port.postMessage(chunk,[chunk.buffer]);
  }
  process(inputs) {
    if (!this.active) return true;
    const c = inputs[0]?.[0];
    if (!c?.length) return true;
    const r = this.r, n = c.length;
    if (this.filtered.length < n) this.filtered = new Float32Array(n);
    const x = this.filtered;
    for(let j=0;j<n;j++){
      const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];
      x[j]=r>=2?(a+b+d)/3:b;
    }
    let t=this.t;
    while(t<n-1){
      const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];
      if (this.count === this.o.length) {
        const grown = new Float32Array(this.o.length * 2);
        grown.set(this.o); this.o = grown;
      }
      this.o[this.count++] = a+(x[k+1]-a)*f; t+=r;
    }
    this.t=t-n;this.p=c[n-1];this.q=x[n-1];
    if(this.count>=1600) this.flush();
    return true;
  }
}
registerProcessor("langcloze-mic", LangclozeMic);
`;

function stopTracks(stream) { stream?.getTracks().forEach(track => track.stop()); }
function closeMic(mic) {
  if (!mic || mic.closed) return;
  mic.closed = true;
  stopTracks(mic.stream);
  for (const node of [mic.source, mic.node, mic.sink]) {
    try { node?.disconnect(); } catch { /* already disconnected */ }
  }
  try { mic.node?.port.close(); } catch { /* already closed */ }
  mic.ctx?.close().catch(() => {});
}

async function openMic(attempt, onChunk, onError) {
  const signal = attempt.abort.signal;
  // Create/resume on the user's actual tap, before any model download or
  // permission await. Use the hardware rate, not a forced 16kHz AudioContext.
  let mic, stage = "audio-context";
  try {
    const ctx = new AudioContext();
    mic = attempt.mic = { ctx };
    const resume = ctx.resume();
    // Permission may take longer than audio-context initialization.
    // Install a rejection handler immediately; await it before listening.
    resume.catch(() => {});
    stage = "microphone";
    const stream = await navigator.mediaDevices.getUserMedia({ audio: {
      echoCancellation: false, noiseSuppression: false, autoGainControl: false,
      channelCount: 1
    } });
    if (signal.aborted) { stopTracks(stream); throw aborted(); }
    mic.stream = stream;
    stage = "audio-worklet";
    for (const track of stream.getAudioTracks()) track.addEventListener("ended", () => {
      if (!mic.closed && !signal.aborted) onError(Error("Microphone disconnected"));
    }, { once: true });
    const blob = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try { await ctx.audioWorklet.addModule(blob); }
    finally { URL.revokeObjectURL(blob); }
    requireActive(signal);
    mic.source = ctx.createMediaStreamSource(stream);
    mic.node = new AudioWorkletNode(ctx, "langcloze-mic");
    mic.sink = ctx.createGain();
    mic.sink.gain.value = 0; // No audio is played back or sent to a speaker.
    mic.node.port.onmessage = ({ data }) => {
      if (data === "flushed") mic.flushed?.();
      else if (data === "discarded") mic.discarded?.();
      else if (data instanceof Float32Array) onChunk(data);
    };
    mic.node.onprocessorerror = () => onError(Error("Microphone processor failed"));
    mic.source.connect(mic.node);
    mic.node.connect(mic.sink);
    mic.sink.connect(ctx.destination);
    stage = "audio-context";
    await resume;
    requireActive(signal);
    if (ctx.state !== "running") throw Error("Microphone audio is not running");
    return mic;
  } catch (error) {
    closeMic(mic);
    throw staged(error, stage);
  }
}

async function flush(mic) {
  if (!mic?.node || mic.closed) return;
  await new Promise(resolve => {
    const timer = setTimeout(resolve, 200);
    mic.flushed = () => { clearTimeout(timer); resolve(); };
    try { mic.node.port.postMessage("flush"); }
    catch { mic.flushed(); }
  });
  mic.flushed = null;
}

// A retry must wait for the worklet acknowledgement; unlike Stop, losing
// this boundary could mix old audio into the next recognition session.
async function discardMic(mic, signal) {
  requireActive(signal);
  if (!mic?.node || mic.closed) throw Error("Microphone not ready");
  await new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      mic.discarded = null;
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => finish(aborted());
    const timer = setTimeout(() => finish(Error("Microphone restart timed out")), 3000);
    mic.discarded = () => finish();
    signal.addEventListener("abort", cancel, { once: true });
    try { mic.node.port.postMessage("discard"); }
    catch (error) { finish(error); }
  });
}

function supported() {
  return typeof AudioContext === "function" && typeof AudioWorkletNode === "function" &&
    typeof Worker === "function" && typeof WebAssembly === "object" &&
    typeof DecompressionStream === "function" &&
    typeof navigator.mediaDevices?.getUserMedia === "function";
}

export function initLangclozeVoice(root) {
  if (!root?.isConnected || root.hidden || root.dataset.langclozeReady !== "true" ||
      root.dataset.langclozeVoiceStarted) return;
  const answer = root.querySelector("#cloze > [data-langcloze-answer]");
  const button = root.querySelector("[data-langcloze-record]");
  const retryButton = root.querySelector("[data-langcloze-retry]");
  const status = root.querySelector("[data-langcloze-voice-status]");
  const row = root.querySelector("[data-langcloze-voice]");
  if (!answer || !button || !status || !row) return;
  const dock = row.querySelector(".langcloze-voice-dock");
  const hint = root.querySelector("[data-langcloze-hint]");
  activeController?.dispose();
  root.dataset.langclozeVoiceStarted = "true";
  let attempt = null, disposed = false, phase = "idle", attempted = false;
  const ctl = { dispose };
  activeController = ctl;
  // Attempt ownership is deliberately independent of the card's validity.
  // Losing the reviewer DOM or ready flag must never prevent cleanup.
  const current = () => !disposed && activeController === ctl && root.isConnected &&
    answer.isConnected && root.contains(answer) && root.contains(button) &&
    !root.hidden && root.dataset.langclozeReady === "true";
  const ownsAttempt = a => !!a && attempt === a && !a.abort.signal.aborted;
  const currentAttempt = a => current() && ownsAttempt(a);
  // Adapt to the existing player's actual layout, including height changes
  // that do not resize the window. No recurring layout work while idle.
  let observedPlayer = null;
  const dockObserver = dock && hint && typeof ResizeObserver === "function"
    ? new ResizeObserver(updateDockLayout) : null;
  function siblingPlayer() {
    const player = root.ownerDocument.getElementById("playerContainer");
    return player?.parentElement === root.parentElement ? player : null;
  }
  function updateDockLayout() {
    if (!current() || !dock || !hint) return;
    const player = siblingPlayer();
    if (player !== observedPlayer) {
      if (observedPlayer) dockObserver?.unobserve(observedPlayer);
      observedPlayer = player;
      if (player) dockObserver?.observe(player);
    }
    const mobileHint = getComputedStyle(hint).position === "fixed";
    const hintRect = hint.getBoundingClientRect();
    const available = player && getComputedStyle(player).position === "fixed"
      ? player.getBoundingClientRect().top - hintRect.height
      : hintRect.top;
    // Keep ~60px for the touch target and padding. On short, wide
    // reviewers, the compact shared row also prevents a long transcript
    // from consuming the entire card area recovered by the smaller player.
    const shortWide = matchMedia("(min-width:560px) and (max-width:768px) and (max-height:420px)").matches;
    root.toggleAttribute("data-langcloze-voice-compact", mobileHint && available < (shortWide ? 160 : 60));
  }
  function visibleControl() {
    // Old normal-flow controls may be reached by scrolling. A fixed Stop
    // control cannot, so also check its actual viewport area and hit target.
    if (document.hidden || !Array.from(button.getClientRects()).some(r => r.width > 0 && r.height > 0)) return false;
    const style = getComputedStyle(button);
    if (style.visibility === "hidden" || style.visibility === "collapse") return false;
    let fixed = false;
    for (let node = button; node; node = node.parentElement) {
      const css = node === button ? style : getComputedStyle(node);
      if (css.display === "none" || css.contentVisibility === "hidden" || parseFloat(css.opacity) === 0) return false;
      fixed ||= css.position === "fixed";
    }
    if (!fixed) return true;
    const rect = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = Math.max(rect.left, viewport?.offsetLeft ?? 0);
    const top = Math.max(rect.top, viewport?.offsetTop ?? 0);
    const right = Math.min(rect.right, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? document.documentElement.clientWidth));
    const bottom = Math.min(rect.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? document.documentElement.clientHeight));
    if (right - left < Math.min(24, rect.width) || bottom - top < Math.min(24, rect.height)) return false;
    // Allow a partially obscured control if there is still a usable target.
    return [[.5, .5], [.25, .25], [.75, .75]].some(([x, y]) => {
      const hit = document.elementFromPoint(left + (right-left)*x, top + (bottom-top)*y);
      return hit === button || button.contains(hit);
    });
  }
  function continueAttempt(a) {
    if (!ownsAttempt(a)) return false;
    if (!current()) { dispose(); return false; }
    if (!visibleControl()) { cancel("Recording cancelled because its controls are not accessible. Resize the reviewer and try again."); return false; }
    return true;
  }
  const say = text => {
    if (!current()) return;
    if (status.textContent === text) return;
    status.textContent = text;
    if (text.includes("\nHeard")) status.scrollTop = status.scrollHeight;
  };
  const labels = { idle: "Record", loading: "Cancel", listening: "Stop", checking: "Cancel" };
  function update() {
    if (!current()) return;
    if (button.textContent !== labels[phase]) button.textContent = labels[phase];
    const pressed = String(phase === "listening");
    if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    const hasMaskedWords = !!answer.querySelector(".current-cloze .langcloze-word-part .blurred-rest");
    button.disabled = phase === "idle" && !hasMaskedWords;
    if (retryButton) {
      retryButton.disabled = !hasMaskedWords ||
        !(phase === "listening" || (phase === "idle" && attempted));
    }
  }
  // A final transcript dispatches one click per concealed letter on the
  // ordinary reveal path. Batch those clicks (and any other synchronous
  // click burst) into one controls update rather than scanning A each time.
  let clickUpdateQueued = false;
  function onCardClick() {
    if (clickUpdateQueued) return;
    clickUpdateQueued = true;
    queueMicrotask(() => { clickUpdateQueued = false; update(); });
  }
  function changePhase(value, text) { phase = value; say(text); update(); }
  function clearAttempt(a, discardEngine) {
    if (attempt === a) attempt = null;
    clearTimeout(a.duration);
    clearInterval(a.visibility);
    a.accept = false;
    a.abort.abort();
    closeMic(a.mic);
    if (a.engine) {
      a.engine.onError = null;
      a.engine.onPartial = null;
      if (discardEngine) a.engine.close();
    }
  }
  function fail(a, error) {
    if (!ownsAttempt(a)) return;
    clearAttempt(a, true);
    if (!current()) { dispose(); return; }
    // Do not display engine output, card text, recording or stack traces.
    let message = "Speech recognition failed. Retry or use Show Hint.";
    if (error?.name === "NotAllowedError" || error?.name === "NotFoundError") {
      message = "Microphone unavailable or permission denied. Use Show Hint or retry.";
    } else if (String(error?.message).includes("assets missing")) {
      message = "Offline speech model missing. Install/sync it, or use Show Hint.";
    } else if (String(error?.message).includes("timed out")) {
      message = "Speech processing timed out. Retry or use Show Hint.";
    } else {
      const details = {
        "microphone": "Microphone could not start. Check app permission and whether another app is recording.",
        "model-fetch": "Could not read local speech assets. Complete media sync and retry.",
        "model-read": "Speech model could not be decoded. Verify/sync the model and retry.",
        "engine-init": "Offline speech engine could not initialize. Retry or use Show Hint.",
        "audio-worklet": "Microphone audio processor could not start. Try updating your reviewer or use Show Hint.",
        "audio-context": "Microphone audio could not start. Retry or use Show Hint.",
      };
      message = details[error?.voiceStage] || message;
    }
    changePhase("idle", message);
  }
  async function start() {
    if (!current() || attempt || button.disabled || !visibleControl()) return;
    if (!supported()) { say("Offline microphone recognition is unavailable on this reviewer."); return; }
    const tokens = collectSpeechAnswer(answer);
    if (!tokens || !tokens.some(token => token.letters.size)) {
      say("Speech reveal needs a text-only answer with concealed words.");
      return;
    }
    attempted = true;
    const a = attempt = { abort: new AbortController(), original: tokens.map(token => token.value),
      accept: false, samples: 0 };
    changePhase("loading", "Preparing offline German recognition. Wait before speaking.");
    // Permission or local media may stall. Bound setup too, including a late
    // permission grant (openMic stops that stream when the attempt is aborted).
    a.duration = setTimeout(() => fail(a, Error("Speech setup timed out")), 60_000);
    // Observe real control visibility only while an attempt owns resources.
    // CSS/media-query/ancestor changes can occur without a DOM mutation.
    a.visibility = setInterval(() => continueAttempt(a), VISIBILITY_CHECK_MS);
    function chunk(data) {
      if (!currentAttempt(a)) {
        if (ownsAttempt(a)) dispose();
        return;
      }
      if (!a.accept || !a.engine?.alive) return;
      const remaining = MAX_SAMPLES - a.samples;
      if (!remaining) return;
      if (data.length > remaining) data = data.slice(0, remaining);
      a.samples += data.length;
      a.engine.audio(data);
      if (a.samples === MAX_SAMPLES && phase === "listening") void stop();
    }
    try {
      // Model and permission initialize concurrently, but no PCM is sent until
      // both are ready and the Worker has acknowledged the new session.
      const micTask = openMic(a, chunk, error => fail(a, error));
      const engineTask = getEngine(a.abort.signal).then(engine => {
        if (!ownsAttempt(a)) throw aborted();
        a.engine = engine;
        if (!continueAttempt(a)) throw aborted();
        engine.onError = error => fail(a, error);
        return engine;
      });
      const [, engine] = await Promise.all([micTask, engineTask]);
      if (!continueAttempt(a)) return;
      const started = await engine.request("start", "started", {}, [], 10_000);
      if (!continueAttempt(a)) return;
      beginListening(a, started);
    } catch (error) { fail(a, error); }
  }
  function beginListening(a, started) {
    clearTimeout(a.duration);
    a.mic.node.port.postMessage("resume");
    a.accept = true;
    const listening = "Read the entire answer phrase, including visible words.";
    changePhase("listening", listening);
    // The changing hypothesis is feedback only, never input to reveal.
    // Scope messages to this session and ignore them after Stop/cancel/retry.
    a.engine.onPartial = data => {
      if (phase !== "listening" || data.id !== started.id ||
          typeof data.transcript !== "string") return;
      const transcript = data.transcript.trim();
      if (transcript === a.preview || !continueAttempt(a)) return;
      a.preview = transcript;
      say(listening + (transcript ? "\nHeard (live): " + transcript : ""));
    };
    // Even if reviewer validity was lost before the deadline, stop()
    // must run for the owning attempt and release its microphone.
    a.duration = setTimeout(() => { if (ownsAttempt(a)) void stop(); }, MAX_DURATION_MS);
  }
  async function retry() {
    if (!current() || retryButton?.disabled) return;
    if (phase === "idle") {
      void start();
      return;
    }
    const a = attempt;
    if (phase !== "listening" || !a || !continueAttempt(a)) return;
    if (!a.engine.supportsRestart) {
      // Mixed-version media: an old Worker cannot reset its active session.
      // Close and start again in this tap rather than finalizing old speech.
      clearAttempt(a, true);
      changePhase("idle", "");
      void start();
      return;
    }
    clearTimeout(a.duration);
    a.accept = false;
    a.preview = "";
    a.samples = 0;
    a.engine.onPartial = null;
    changePhase("loading", "Restarting recognition. Wait before speaking.");
    try {
      // Stop routing old chunks immediately. Both channels are FIFO: the
      // worklet discards its buffer and a new Worker session follows all
      // previously posted PCM, without ever producing a grading transcript.
      const [, started] = await Promise.all([
        discardMic(a.mic, a.abort.signal),
        a.engine.request("restart", "started", {}, [], 10_000),
      ]);
      if (!continueAttempt(a)) return;
      beginListening(a, started);
    } catch (error) { fail(a, error); }
  }
  async function stop() {
    const a = attempt;
    if (!a || phase !== "listening" || !continueAttempt(a)) return;
    clearTimeout(a.duration);
    changePhase("checking", "Checking the completed recording..." +
      (a.preview ? "\nHeard (live): " + a.preview : ""));
    try {
      await flush(a.mic);
      if (!continueAttempt(a)) return;
      a.accept = false;
      closeMic(a.mic);
      const result = await a.engine.request("stop", "final", {}, [], 90_000);
      if (!continueAttempt(a)) return;
      const transcript = typeof result.transcript === "string" ? result.transcript.trim() : "";
      if (!transcript) {
        clearAttempt(a, false);
        changePhase("idle", a.samples
          ? "No speech detected. Audio was received, but no words were recognized."
          : "No microphone audio received. Check input permission and device.");

        return;
      }
      const matches = revealSpokenWords(answer, a.original, transcript, () => currentAttempt(a));
      if (!continueAttempt(a)) return;
      clearAttempt(a, false);
      // Local, transient feedback for the completed recording, not an answer
      // or grading signal. textContent prevents any interpreted markup.
      const heard = "\nHeard: " + transcript;
      if (!matches) changePhase("idle", "The answer changed or speech could not be matched. Try again." + heard);
      else if (!matches.revealed) changePhase("idle", "No new words matched. Try the full phrase again or use Show Hint." + heard);
      else changePhase("idle", matches.revealed + " word(s) revealed." +
        (matches.remaining ? " Read the full phrase again to reveal more." : " All answer words visible.") + heard);
    } catch (error) { fail(a, error); }
  }
  function cancel(message = "Recording cancelled.") {
    if (!attempt) return;
    clearAttempt(attempt, true);
    changePhase("idle", message);
  }
  function click() {
    if (!current()) return;
    if (phase === "idle") void start();
    else if (phase === "listening") void stop();
    else cancel();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (attempt) clearAttempt(attempt, true);
    if (activeController === ctl) activeController = null;
    observer.disconnect();
    dockObserver?.disconnect();
    window.removeEventListener("resize", updateDockLayout);
    window.visualViewport?.removeEventListener("resize", updateDockLayout);
    root.removeEventListener("click", onCardClick);
    button.removeEventListener("click", click);
    retryButton?.removeEventListener("click", retry);
    window.removeEventListener("pagehide", dispose);
    document.removeEventListener("visibilitychange", visibility);
  }
  function visibility() { if (document.hidden && attempt) cancel(); }
  const observer = new MutationObserver(records => {
    if (!current()) dispose();
    // Live and final transcript writes cannot replace the player/card.
    // Avoid a duplicate layout/hit-target scan for our own status text.
    // The active watchdog still checks accessibility independently.
    else if (!records.every(record => record.type === "childList" && record.target === status)) {
      if (dock && hint && siblingPlayer() !== observedPlayer) updateDockLayout();
      if (attempt) continueAttempt(attempt);
    }
  });
  observer.observe(root.ownerDocument.documentElement, { subtree: true, childList: true });
  observer.observe(root, { attributes: true, attributeFilter: ["hidden", "data-langcloze-ready"] });
  root.addEventListener("click", onCardClick);
  button.addEventListener("click", click);
  retryButton?.addEventListener("click", retry);
  window.addEventListener("pagehide", dispose, { once: true });
  document.addEventListener("visibilitychange", visibility);
  // Missing module/media never break ordinary hints. Unsupported diagrams
  // stay entirely on the existing manual reveal path.
  if (!collectSpeechAnswer(answer)) {
    button.disabled = true;
    say("Speech reveal is available for text-only answers.");
    button.hidden = true;
    dispose();
    return;
  }
  row.hidden = false;
  if (retryButton) retryButton.hidden = false;
  updateDockLayout();
  window.addEventListener("resize", updateDockLayout);
  window.visualViewport?.addEventListener("resize", updateDockLayout);
  if (root.querySelector("#q-audio, #audiomoney") || document.querySelector("#playerContainer")) {
    say("Wait for card audio to finish, then tap Record.");
  }
  update();
}
