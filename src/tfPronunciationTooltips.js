import { wrapPronunciations } from "./_pronunciationTooltips.js";

function renderClozeFields() {
  const sources = document.querySelectorAll('#cloze[data-cloze-profile="tf"][data-cloze-anything-initialized="true"], #cloze-question-source');
  for (const source of sources) {
    // The question source is grading input until the back-side cloze mount finishes.
    if (source.id === "cloze-question-source" &&
        !document.querySelector('#cloze[data-cloze-phase="answer"]')) continue;
    const fields = source.querySelectorAll("[data-tf-pronunciation]");
    wrapPronunciations(fields.length ? fields : source);
  }
}

function renderMatchingFields() {
  wrapPronunciations(document.querySelectorAll(".tf-col-title, .tf-chip > [data-tf-pronunciation]"));
}


let listeningDocument;
export function initTfPronunciationTooltips() {
  if (listeningDocument !== document) {
    document.addEventListener("anki:cloze-content-updated", renderClozeFields);
    document.addEventListener("anki:tf-matching-updated", renderMatchingFields);
    listeningDocument = document;
  }
  wrapPronunciations([...document.querySelectorAll("[data-tf-pronunciation]:not(#cloze *)")]
    .filter(field => !field.querySelector("#cloze, #cloze-question-source")));
  renderClozeFields();
  renderMatchingFields();
}
