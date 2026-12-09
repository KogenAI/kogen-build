# Tell the builder how to edit and what not to run

Slug: build-prompt-says-how-to-edit
Model: not applicable — a wording change to a static prompt file; there is no state or interacting rule
Acceptance:
- .kogen/intents/build-prompt-says-how-to-edit/acceptance.feature
- features/steps/build-prompt-says-how-to-edit__steps.js

One real Build made 138 shell calls and 2 file writes, and ran the package tests four times itself. The builder prompt `build/prompts/builder.md` says nothing about how to edit files and only advises against duplicating the complete gate. Add two rules to it and keep every other rule:

- Edit: change existing files with the write_file tool, not with shell commands such as sed, perl, tee or here-documents.
- Test: never run the project's complete test suite or the whole gate, because Kogen runs it at finish; run only focused tests of the files being changed.

The testing rule replaces the old sentence that only advised avoiding duplication of the whole gate. The rule not to commit, push, stash, reset or switch branches stays as it is, as does every other rule. The prompt's recorded size and SHA-256 in `build/testdata/prompts_golden.json` change with it, deliberately.

## Decisions
- The editing rule is one new bullet in the Rules list of `build/prompts/builder.md` that says to change existing files with write_file and names sed, perl, tee and here-documents as not to be used for editing. (decision: D1, round 1) (evidence: build/prompts/builder.md) (source: request)
- The testing rule is the existing tests bullet reworded in place: it says never to run the project's complete test suite or the whole gate, because Kogen runs it at finish, and to run only focused tests of the files being changed. The old advice to avoid duplicating the whole gate is replaced by it, not kept beside it. (decision: D2, round 1) (evidence: build/prompts/builder.md) (source: request)
- Every other rule stays, including the git rule not to commit, push, stash, reset or switch branches. (decision: D3, round 1) (constraint: no other rule is removed or weakened) (evidence: build/prompts/builder.md) (source: request)
- The builder prompt is recorded as byte length and SHA-256 in `build/testdata/prompts_golden.json`, compared by TestPromptsAreByteEqualToTheElixirFunctions; the golden is updated to the new prompt bytes (by the tests' documented `-update` mechanism or by hand), and no other golden changes. (decision: D4, round 1) (evidence: build/policy_test.go; build/testdata/prompts_golden.json) (source: request)
- Acceptance reads the prompt's bullet rules and requires a single bullet carrying each rule's key words rather than an exact sentence, so any faithful wording passes. (decision: D5, round 1) (assumption: the exact wording of the new rules is left to the builder) (source: request)

## Source comparison
- Addressed: acceptance 1 (editing rules name write_file and sed, perl, tee, here-documents) by scenario "A maintainer reads the editing rules of the builder prompt".
- Addressed: acceptance 2 (never run the complete test suite or the whole gate; only focused tests) by scenario "A maintainer reads the testing rules of the builder prompt".
- Addressed: acceptance 3 (git rule still there) and "keep every other rule" by scenario "A maintainer reads the git rules of the builder prompt", which also checks each other original rule is still present by its opening words.
- Superseded: the old testing sentence that only said to avoid duplicating the whole gate in shell.

## Tests
- The prompt tells the builder to edit existing files with write_file and not with sed, perl, tee or here-documents: scenario "A maintainer reads the editing rules of the builder prompt" (scenario)
- The prompt tells the builder never to run the complete test suite or the whole gate and to run only focused tests: scenario "A maintainer reads the testing rules of the builder prompt" (scenario)
- The git rule and every other original rule are kept: scenario "A maintainer reads the git rules of the builder prompt" (scenario)
- The prompt's recorded bytes match the new prompt: update `build/testdata/prompts_golden.json` so the existing TestPromptsAreByteEqualToTheElixirFunctions passes (existing)

## Feasibility
- none
