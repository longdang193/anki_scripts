# Adaptive review

A small, read-only package for interval-dependent front layouts. It is deployed
as `_adaptiveReview.js` by both `gv` and `langcloze` (or `deploy-media.ps1
adaptive_review`). It does **not** modify Anki/FSRS scheduling, card data, or
review history. Rendering and optional learning features remain card-specific.

## Use in a template

```js
import { readReviewContext, resolveReviewStage } from "./_adaptiveReview.js";

const info = await readReviewContext(root);
const stage = resolveReviewStage(info?.days, "recognition", [
  [14, "production"],
  [32, "recall"],
]);
// Only render if this exact root still owns the question.
```

Boundaries must be ascending nonnegative integer day counts; a missing
interval uses the named fallback. A card type supplies its own settings and
layout stages. When necessary, request native repetitions with
`repetitionsFor: days => /* should this stage use repetitions? */`. The
optional `onIntervalCandidate(days)` callback may begin independent work before
native repetitions resolve; never publish a layout using unverified candidate
data. The final result is `{source, reviewType, days, reps}` or `null`.
`reviewType` is the Android native card type (`0=new`, `1=learning`,
`2=review`, `3=relearning`); Desktop has only interval data. New/learning
intervals are zero, while a missing interval is null. Native card ID is checked
before and after reading. Repetitions are not requested unless opted in.

The default lookup budget is 850 ms on Desktop, 3 seconds on a cold Android
reviewer. An existing caller can set `timeoutMs` (WORD retains its original
850 ms total lookup and module-load budget). Desktop's missing-bridge result after a full lookup
is cached per reviewer, not per card; shorter budgets do not poison that cache, and a late installed or pending bridge
is detected again. No previous card's interval is cached or reused.

## Desktop custom scheduling

Use [desktop-scheduling.js](desktop-scheduling.js) in Deck Options > Custom
Scheduling. It is the existing WORD hook relocated unchanged; if installed,
do not paste it again. The existing `gvAdaptiveWordDesktop` bridge and
`data-gv-adaptive-word` question ticket are retained for compatibility. Mark
future adaptive front roots with that attribute on their `<section>` element.
No Desktop hook is needed on AnkiDroid.

## Updating existing cards

Deploy the media before updating the WORD template, and sync media and note
types on mobile. `gv` and `langcloze` both declare this package dependency.
The existing setup workflow preserves the WORD threshold/autoplay and
Langcloze cutoffs. No new fields, card recreation or schedule changes.

## Optional rating feedback

The Langcloze opt-in native adapters are separate from the shared read-only
interval package: `langcloze_rating_addon/` for Desktop and
`langcloze-rating-scheduling.js` for Android. Only their own compact card
custom-data namespace is written, on a confirmed native answer; they are not
needed by VOCAB or any other card type. See the [Langcloze guide](../../note_types/langcloze/README.md).
