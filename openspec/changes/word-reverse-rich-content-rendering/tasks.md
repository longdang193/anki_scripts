## 1. Shared note-link rendering

- [ ] 1.1 Define or reuse one idempotent, DOM-preserving renderer for supported note-link markers and current platform destinations.
- [ ] 1.2 Apply it to all displayed reverse-front meaning, German context, and translation fields, and keep hidden cache fields unchanged; retain equivalent back behavior.
- [ ] 1.3 Add focused front/back contract coverage for every eligible field, escaped brackets, formatting, malformed/split markers, existing anchors, marker titles, and repeated initialization.

## 2. Rich-content-safe hint rendering

- [ ] 2.1 Snapshot hint targets before display-field changes; render links before hint concealment and use a logical text stream mapped back to DOM ranges.
- [ ] 2.2 Preserve element structure and attributes, and exclude style, script, template, and pronunciation-tooltip contents from phrase matching.
- [ ] 2.3 Add the minimal Yomitan-shaped fixture defined in the spec, including a phrase split across inline markup and a note link in a visible meaning field.
- [ ] 2.4 Cover longest-first overlapping matches, Unicode word boundaries, empty versus nonmatching targets, exclusion words, tooltip preservation, and show-all compatibility.
- [ ] 2.5 Verify progressive reveal, early keyboard input during async loading, concealed-character click behavior, and ordinary note-link navigation.

## 3. Integration and live evidence

- [ ] 3.1 Run the focused contract and runtime checks for affected shared behavior and German vocabulary templates.
- [ ] 3.2 Run the repository's full test suite and resolve or document relevant failures.
- [ ] 3.3 Confirm test evidence distinguishes shared utility behavior from reverse-template integration behavior.

Deployment, source/deployed hash comparison, AnkiConnect read-back, and target-WebView verification are optional post-implementation rollout evidence. They are outside completion of this OpenSpec change and require the applicable deployment authorization.
