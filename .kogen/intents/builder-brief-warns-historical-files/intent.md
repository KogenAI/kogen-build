# Warn the builder off other Intents' history

Slug: builder-brief-warns-historical-files
Model: not applicable — the change is one fixed passage of the builder's opening brief; it has no state or interacting rules
Acceptance:
- .kogen/intents/builder-brief-warns-historical-files/acceptance.feature
- features/steps/builder-brief-warns-historical-files__steps.js
- features/steps/builder-brief-warns-historical-files__driver/fixture_test.go.txt

Build refuses a candidate with `history_changed` only after a full verification, and the builder's brief never warns about it. `build/history.go` defines the approved historical files as every file in another Intent's folder under `.kogen/intents`, and the step files and drivers in `features/steps` named after another Intent. A Build that passed every check but edited such a driver lost about an hour. This Intent adds a historical-files notice to the stable part of the builder's opening brief, right after the shared test support notice, and a Go test for it. It adds no refusal, setting or check and changes no other behavior; the refusal in `build/history.go` stays as it is.

The notice is a new constant `historicalFilesNotice` in `build/prompt_text.go`, joined in `Attempt.brief` in `build/builder.go` right after `sharedSupportNotice` (as `sharedSupportNotice + "\n\n" + historicalFilesNotice + "\n\n"`), so it is its own paragraph of the stable part and not part of the dynamic part or of the review brief. It states, in these pinned words (the rest of the wording is free):
- files in another Intent's folder under `.kogen/intents` are never edited or deleted (the words `another Intent`, `.kogen/intents` and `never` and an `edit` word in one sentence);
- step files and drivers in `features/steps` named after another Intent are never edited or deleted (the words `features/steps`, `step files`, `drivers`, `named after another Intent`, `never` and an `edit` word in one sentence);
- a new step file needs its own world key rather than a shared fixture key (the words `new step file`, `own world key` and `shared fixture key` in one sentence);
- the Intent's own folder under `.kogen/intents` and newly added files remain editable (the words `own folder`, `.kogen/intents`, `newly added files` and `editable` in one sentence), so the notice is not a blanket ban on those paths.

The Build writes the Go test `build/history_notice_test.go` (package `build`, using the existing scripted provider helpers such as `newEnv`) that runs one scripted native Build and asserts that the first builder request carries the notice right after the shared test support notice with each of the four statements above. Its names must not start with `TestAcceptance` (the acceptance fixture owns that prefix) and its file must not be named `history_notice_acceptance_test.go`.

The model-facing goldens that record the builder's stable brief (`build/testdata/context-golden.json`, `build/testdata/context-external-golden.json`, `build/testdata/named-feedback-compat.json`) change deliberately by exactly this one paragraph; regenerate them with the tests' documented `-update` mechanism run only for the golden tests, or edit them by hand, and review that nothing else in them changes. Nothing is replaced or removed.

## Decisions
- The notice is one new constant in `build/prompt_text.go`, joined into the stable part of `Attempt.brief` in `build/builder.go` immediately after `sharedSupportNotice`, as the request states. (evidence: build/builder.go; build/prompt_text.go) (source: request)
- Acceptance runs the real brief composition through a scripted native Build of an Intent with slug `alpha`, as the request's first acceptance names: the acceptance fixture writes and approves the Intent `alpha` in the test environment and builds it, with an acceptance script that reports a green run of alpha's feature. (constraint: the scripted Build is of the Intent with slug `alpha`) (evidence: build/helper_test.go; build/main_test.go) (revises: D2 because the request names an Intent with slug `alpha`, and the fixture can build that Intent when it supplies its own green acceptance report) (source: request)
- The notice says the four things of the request (other Intents' folders under `.kogen/intents` and other Intents' step files and drivers in `features/steps` are never edited or deleted; a new step file needs its own world key rather than a shared fixture key; the current Intent's own folder and newly added files remain editable) and its wording is otherwise free; acceptance requires pinned words within one sentence each rather than an exact text. (constraint: the notice states "never edited or deleted" for the historical files, not a weaker advice) (evidence: build/history.go) (source: request)
- The Go test is `build/history_notice_test.go` and uses the existing scripted-provider test environment, as `build/shared_support_test.go` does for the shared-support notice. (evidence: build/shared_support_test.go; build/helper_test.go) (source: request)
- The brief's recorded goldens are updated for the one added paragraph and for nothing else; the refusal in `build/history.go` and the builder instructions `build/prompts/builder.md` are unchanged. (evidence: build/testdata/context-golden.json; build/testdata/context-external-golden.json; build/testdata/named-feedback-compat.json; build/context_external_test.go) (source: request)
- The notice is one new constant historicalFilesNotice in build/prompt_text.go, joined into the stable part of Attempt.brief right after sharedSupportNotice. (decision: D1, round 1) (constraint: not in the dynamic part or the review brief) (evidence: build/builder.go; build/prompt_text.go) (assumption: none) (source: request)
- Acceptance runs the real brief composition through a scripted native Build of an Intent with slug alpha, as the request's first acceptance names: the acceptance fixture writes and approves the Intent alpha in the test environment and builds it, with an acceptance script that reports a green run of alpha's feature. (decision: D3, round 1) (constraint: the scripted Build is of the Intent with slug `alpha`) (evidence: build/helper_test.go; build/main_test.go) (assumption: none) (revises: D2 because the request names an Intent with slug alpha, and the fixture can build that Intent when it supplies its own green acceptance report) (source: request)
- The notice says the four things of the request (other Intents' folders under .kogen/intents and other Intents' step files and drivers in features/steps are never edited or deleted; a new step file needs its own world key rather than a shared fixture key; the current Intent's own folder and newly added files remain editable) and its wording is otherwise free; acceptance requires pinned words within one sentence each rather than an exact text. (decision: D4, round 1) (constraint: the notice states "never edited or deleted" for the historical files, not a weaker advice) (evidence: build/history.go) (assumption: none) (source: request)
- The Go test is build/history_notice_test.go and uses the existing scripted-provider test environment, as build/shared_support_test.go does for the shared-support notice. (decision: D5, round 1) (evidence: build/shared_support_test.go; build/helper_test.go) (assumption: none) (source: request)
- The brief's recorded goldens are updated for the one added paragraph and for nothing else; the refusal in build/history.go and the builder instructions build/prompts/builder.md are unchanged. (decision: D6, round 1) (evidence: build/testdata/context-golden.json; build/testdata/context-external-golden.json; build/testdata/named-feedback-compat.json; build/context_external_test.go) (assumption: none) (source: request)

## Source comparison
- Addressed: the stable brief of an Intent with slug `alpha` carries the sentence that files in another Intent's folder under `.kogen/intents` are never edited (scenario "The builder's opening brief for an Intent with slug `alpha` carries the historical-files warning"); a notice only in the dynamic part or the review brief is not found right after the shared notice in the stable text block.
- Addressed: step files and drivers in `features/steps` named after another Intent are never edited (scenario "The warning names the step-file rule for drivers").
- Addressed: a new step file uses its own world key instead of the shared fixture key (scenario "The brief tells the builder how to add steps without touching a shared driver").
- Addressed: the Intent's own folder under `.kogen/intents` and newly added files stay editable, which a blanket ban fails (scenario "The warning leaves the Intent's own files open").
- Addressed: the Go test `build/history_notice_test.go`, and the goldens of the brief, listed under Tests.
- Omitted by design: the Studio 60aa31a4 incident narrative; it needs no change in this module.

## Tests
- The stable brief carries the historical-files notice right after the shared test support notice, with the four statements: scenarios of acceptance.feature, and the new Go test `build/history_notice_test.go` using the scripted native Build (integration)
- The brief goldens record the added paragraph and nothing else: update `build/testdata/context-golden.json`, `build/testdata/context-external-golden.json` and `build/testdata/named-feedback-compat.json` so the existing golden tests pass (existing)
- The refusal of changed historical files is unchanged: the existing history tests of `build/history.go` (existing)

## Feasibility
- none
