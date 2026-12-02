# Wait before editing a running check's inputs

Slug: builder-wait-before-editing-test-inputs
Model: not applicable — this changes prompt text, not tool-job or verification state
Acceptance:
- .kogen/intents/builder-wait-before-editing-test-inputs/acceptance.feature
- features/steps/builder-wait-before-editing-test-inputs__steps.js
- features/steps/builder-wait-before-editing-test-inputs__driver/check.cjs
- features/steps/builder-wait-before-editing-test-inputs__driver/openings_test.go.txt

Tell builders to wait for the test job they started on the mutable candidate before editing any checked input, including tracked tests and implementation files. If an edit cannot wait, stop that same check through the available job control and wait for the stop before editing. During ordinary debugging, run the smallest relevant check, preserve its exit status, and leave the full suite to configured Verify after edits settle. A broad local run remains appropriate when the approved change or actual evidence requires it.

This adds guidance, not an enforcement mechanism. Do not change job tools, Studio's source identity refusal, check configuration, or the authoritative Verify and independent Review path. The ordinary way to pass is to check settled candidate inputs, not to make stale evidence acceptable. No existing path is retired.

## Decisions
- Add the rule once to the existing shared Build passage in `build/prompt_text.go`, directly after the smallest-relevant-check sentence and before the existing finish guidance; both native and external builders receive it. (evidence: build/prompt_text.go; build/builder.go; build/shared_support_test.go) (assumption: the feature's fixed passage is the chosen concise wording for the requested prompt behavior) (source: request)
- Keep configured Verify and independent Review on the existing finish path; the new instruction uses available job control without adding a control or changing Studio's source identity refusal. (evidence: build/route.go; build/build_test.go; build/executor_test.go) (source: request)
- Update only the opening-prompt goldens that record the new text: `build/testdata/context-golden.json`, `build/testdata/context-external-golden.json` and `build/testdata/named-feedback-compat.json`. Regenerate them with `go test ./build -run '^(TestOpeningMessageEqualsTheElixirReference|TestContextExternalNativeBytes|TestNamedFeedbackCompatibility)$' -update` and review the diff for only the new passage; do not change normalization, `build/prompts/builder.md`, its digest golden, or tool definitions. (evidence: README.md; build/golden_test.go; build/context_external_test.go; build/named_feedback_test.go; build/prompts/builder.md; build/testdata/prompts_golden.json) (source: request)

## Source comparison
- Addressed: [issue](https://app.kogen.studio/workspaces/optimum/projects/kogen/issues/facabf11-9d17-427f-890d-7acf1841fd40) and [observed run](https://app.kogen.studio/workspaces/optimum/projects/studio/issues/ad510e7f-2165-4dac-9b8c-d784e217927e?revision=3). The feature records Build 3ba59142, the live full Mix test, the tracked `test/loop_live_test.exs` edit and the three stale-package refusals. Its single scenario checks the instruction intended to prevent that overlap: finish the same job, or stop it and wait for the stop, before editing any checked input, including tracked tests.
- Addressed: the model-free scenario checks the shared passage assembled for both builder routes, with the original focused-check, finish, and independent Review guidance flanking the sequencing and settled-input Verify instructions. The existing finish-route tests and configured gate stay in place.
- Omitted by design: no new job API, source-guard change, or live Studio/browser rerun in this repository. The acceptance proves delivered prompt text, not model compliance; it neither overrides nor retests the observed Studio refusal.

## Tests
- The wait-for-completion and stop-and-wait alternatives cover tracked tests as well as implementation files, adjacent to the existing focused check and Verify guidance: the Cucumber scenario captures both build openings using the existing deterministic `openings` fixture and checks the passage against the assembled output (regression)
- The complete assembled prompt snapshots change only by the guidance: regenerate the snapshots for `TestOpeningMessageEqualsTheElixirReference`, `TestContextExternalNativeBytes` and `TestNamedFeedbackCompatibility`, then run them without update (existing)
- The ordinary finish route still runs configured Verify and sends only a green candidate to independent Review: retain `TestRedVerificationIsFedBackToTheSameBuilderAndRepaired` and `TestExternalFinishClaimOnARedTreeGetsFeedbackNotACommit` (existing)

## Feasibility
- evidence: {"id":"assembled-openings","kind":"observer","inputs":[".kogen/intents/builder-wait-before-editing-test-inputs/acceptance.feature",".kogen/intents/builder-wait-before-editing-test-inputs/controls.json","build/context_external_test.go"],"observers":["features/steps/builder-wait-before-editing-test-inputs__driver/check.cjs","features/steps/builder-wait-before-editing-test-inputs__driver/openings_test.go.txt"],"checks":[{"name":"good","command":"node features/steps/builder-wait-before-editing-test-inputs__driver/check.cjs good","exit":0,"output":"observed the focused-check, sequencing and Verify passage in both Build openings\n"},{"name":"bad","command":"node features/steps/builder-wait-before-editing-test-inputs__driver/check.cjs bad","exit":1,"output":"native Build opening lacks the focused-check, sequencing and Verify passage\n"}]}
- The tool probe found Go 1.27.2 and Node 24.21.0 with the configured Cucumber paths available (exit 0). The fixture inventory found the existing guidance in the three opening goldens (exit 0). The control-generation probe prepared one prompt-only overlay and four targeted wrong variants (exit 0).
- Focused baseline probes passed the named native opening, executor matrix, native/external reuse guidance, and Verify/Review tests. A separate capture on the unchanged prompt returned both openings with the old focused and finish guidance but without the inserted rule (exit 0).
- In a scratch copy, the targeted regeneration changed only the three opening goldens alongside the prompt owner; removing the inserted passage from the decoded snapshots reproduced their original values. The focused run without `-update` passed (exit 0).
