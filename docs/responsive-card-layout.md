# Responsive review card layout

The shared card stylesheet defines separate typography and content-spacing
tokens from the existing button, hint and audio-player tokens. At normal zoom,
body text is 18–20 CSS px, primary words/headings are 22–26 px, supporting text
is 16–18 px, and horizontal card gutters vary between 8 and 24 px.
TF/Langcloze caps its existing model gutters at 20 px. These values do not
change authored field contents, card fields, cloze selection or reviewer zoom.

## Deployment and older cards

Deploy the synchronized shared and package CSS media normally. Update the
tracked model styles and changed vocabulary/dialogue templates together with
the other tracked package media. TF and Langcloze share the same model
stylesheet. Existing vocabulary, speaking and listening templates that already
load the corresponding package CSS pick up its geometry even if their older
model stylesheet has a plain .card rule after imports. No changes are made to
WaveSurfer, Show Hint or native reviewer controls.

A collection can also contain custom or older models without any of these
shared/package CSS references (for example a standalone Cloze/FITB model).
They are deliberately not silently changed by media deployment. For each such
model, inspect the existing Styling once; after explicit deployment approval,
adapt only its existing .card font-size and padding declarations to the
responsive values below, keeping its font-family, field-specific typography,
colors and layout rules. Legacy sides without a shared reference can use the
same narrow adaptation. This avoids importing unrelated audio, dot or table
rules into a custom model:

    font-size: clamp(18px, calc(16px + .4vw), 20px);
    padding: clamp(6px, 1.4vw, 14px) clamp(8px, 2.4vw, 24px);

If a legacy model deliberately uses another geometry (for example fixed-width
image layouts), preserve that behavior rather than overwriting the full style.
Retain existing CSS and add no fields or note content.

## Mobile Mermaid viewer

The controls use their own compact UI font, explicit margins, 44px minimum
targets and a single row when the available width permits. Fit centers the
actual diagram in the scroll viewport; zooming retains two-dimensional
panning. The modal dims the card behind it, not Anki's native grading controls.
The existing SVG and concealed-label/input nodes remain unchanged.

## Verification

Run the actual template fixture matrix:

    node tests/test-responsive-card-spacing.js

To generate local before/after metrics and screenshots against an available
revision, set CARD_SPACING_BASELINE and CARD_SPACING_SCREENSHOTS, then run that
test. It checks Desktop, Android portrait, narrow portrait and short landscape.
The Mermaid viewer regression suite separately covers toolbar height, touch
targets, large inherited font and 200% text autosizing.
