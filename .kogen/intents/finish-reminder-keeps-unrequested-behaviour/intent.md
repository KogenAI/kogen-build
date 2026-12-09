# Remind the builder to keep unrequested behaviour

Slug: finish-reminder-keeps-unrequested-behaviour
Model: not applicable — one fixed text constant grows by one sentence; no state, transition or stop rule changes
Acceptance:
- .kogen/intents/finish-reminder-keeps-unrequested-behaviour/acceptance.feature
- features/steps/finish-reminder-keeps-unrequested-behaviour__steps.js

When a whole-Intent verification pass is red and its feedback goes back to the builder, the feedback already ends with the finish reminder, the constant `finishReminder` in `build/prompt_text.go`, appended by `verifyAndReview` in `build/builder.go`. Extend that constant so the reminder also says: behaviour, output, diagnostics and error paths that the base commit already produces and the Intent does not name as changing must still be produced, and the builder compares each rewritten path with the base version before it calls finish again. Use this sentence, appended to the existing reminder sentence after one space, so the reminder stays one single-line block:

```text
Behaviour, output, diagnostics and error paths that the base commit already produces and the Intent does not name as changing must still be produced: compare each rewritten path with the base version before you call finish again.
```

The existing reminder sentence is kept as it is. The reminder stays one block at the very end of the feedback, after one blank line, and appears once per returned red pass: the feedback of a later pass carries one reminder and none of an earlier pass's feedback or reminder. The change is the text of the constant; where the reminder is appended, `build/prompts/builder.md` (which already states the standing rule) and the `kogen-build` flags and output stay as they are. No setting is added.

The golden that records the reminder text (`build/testdata/named-feedback-compat.json`, read by `TestNamedFeedbackCompatibility`) must be regenerated deliberately with `go test ./build -update` so that it records the extended reminder; review its diff and confirm that only the reminder text changed there and that no other golden changed. `TestWholeIntentRedFeedbackEndsWithTheFinishReminder` reads the constant and keeps covering the native, external and stage-gate routes unchanged.

## Decisions
- The extension is added to the single constant `finishReminder`, after the existing sentence, so that the reminder stays one single-line block at the very end of the feedback (constraint: the feedback ends with a blank line and one single-line reminder block) (evidence: build/prompt_text.go; build/builder.go; build/named_feedback_test.go) (source: request)
- The reminder is computed and appended afresh for each returned red pass and never stored in the history, so it appears once per returned red pass and does not pile up (decision: D2, round 1) (constraint: the feedback of red pass n holds the reminder exactly once and no feedback of an earlier pass) (evidence: build/builder.go) (source: request)
- The words fixed by the request are behaviour, output, diagnostics, error paths, base commit, compare, rewritten and base version; the exact sentence above is the Shaper's wording of them, and the acceptance asserts only the words diagnostics, error paths, base version, compare and rewritten (assumption: the wording of the sentence beyond the request's own words is acceptable) (source: request)
- The standing instructions in build/prompts/builder.md are not changed, because the request names only the feedback reminder (decision: D4, round 1) (evidence: build/prompt_text.go) (source: request)
- The extension is added to the single constant finishReminder, after the existing sentence, so that the reminder stays one single-line block at the very end of the feedback (decision: D1, round 1) (constraint: the feedback ends with a blank line and one single-line reminder block) (evidence: build/prompt_text.go; build/builder.go; build/named_feedback_test.go) (source: request)
- The words fixed by the request are behaviour, output, diagnostics, error paths, base commit, compare, rewritten and base version; the exact sentence is the Shaper's wording of them, and the acceptance asserts only the words diagnostics, error paths, base version, compare and rewritten (decision: D3, round 1) (assumption: the wording of the sentence beyond the request's own words is acceptable) (source: request)

## Source comparison
- addressed: extended reminder in the feedback of a red pass; source request; acceptance scenario "A native Build whose first verification pass is red returns feedback that ends with the extended reminder".
- addressed: once per returned red pass without piling up; source request; acceptance scenario "A Build that goes red twice gets the reminder on each returned pass without it piling up".
- addressed: the reminder tells the builder to compare each rewritten path with the base version; source request; acceptance scenario "The reminder text mentions a rewritten path being compared with the base version, so the builder is told to check rather than only to remember".
- omitted: a sentence only in build/prompts/builder.md; the request names the feedback reminder, and the scenarios reject a Build that leaves the feedback without it.

## Tests
- the reminder at the end of the red feedback names diagnostics, error paths and the base version, once: the first acceptance scenario (scenario)
- a second red pass gets one reminder without the first pass's feedback or reminder: the second acceptance scenario (scenario)
- the reminder tells the builder to compare a rewritten path with the base version: the third acceptance scenario (scenario)
- the reminder stays at the end of native, external and stage-gate-free feedback: TestWholeIntentRedFeedbackEndsWithTheFinishReminder in build/named_feedback_test.go (existing)
- the golden of the ordinary feedback records the extended reminder: TestNamedFeedbackCompatibility with build/testdata/named-feedback-compat.json regenerated (existing)

## Feasibility
- evidence: {"id":"finish-reminder-observer","kind":"observer","inputs":["features/steps/finish-reminder-keeps-unrequested-behaviour__steps.js",".kogen/intents/finish-reminder-keeps-unrequested-behaviour/acceptance.feature"],"observers":["features/steps/finish-reminder-keeps-unrequested-behaviour__steps.js"],"checks":[{"name":"good","command":"\"$KOGEN_NODE\" features/steps/finish-reminder-keeps-unrequested-behaviour__steps.js control-good","exit":0,"output":"observer accepted\n"},{"name":"bad","command":"\"$KOGEN_NODE\" features/steps/finish-reminder-keeps-unrequested-behaviour__steps.js control-bad","exit":1,"output":"observer rejected\n"}]}
