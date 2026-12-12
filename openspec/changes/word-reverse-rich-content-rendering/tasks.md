## 1. Shared note-link rendering

- [ ] 1.1 Define or reuse one idempotent renderer for supported note-link markers and current platform destinations.
- [ ] 1.2 Initialize the renderer on the `WORD_(REVERSE)` front and retain equivalent behavior on the back.
- [ ] 1.3 Add focused front/back contract coverage for plain markers, escaped brackets, surrounding markup, and repeated initialization.

## 2. Rich-content-safe hint rendering

- [ ] 2.1 Update the shared hint/phrase path to transform eligible text nodes while preserving supported field markup and interactions.
- [ ] 2.2 Exclude style, script, and template contents from visible-text phrase processing.
- [ ] 2.3 Add runtime coverage for the supplied Yomitan content shape, nested markup, matching and non-matching targets, and plain-text compatibility.
- [ ] 2.4 Verify reveal button/keyboard behavior and note-link navigation when concealment occurs inside formatted text or a link title.

## 3. Integration and live evidence

- [ ] 3.1 Run the focused contract and runtime checks for affected shared behavior and German vocabulary templates.
- [ ] 3.2 Run the repository's full test suite and resolve or document relevant failures.
- [ ] 3.3 Deploy only the requested German vocabulary media when implementation rollout is authorized, verify source/deployed hashes, and read the model back through AnkiConnect.
- [ ] 3.4 Verify `WORD_(REVERSE)` on the target Anki/WebView platform with both a note-link example and the rich glossary example; report any unavailable live evidence explicitly.
