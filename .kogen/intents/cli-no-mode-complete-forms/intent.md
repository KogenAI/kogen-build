# Pin every mode in the no-mode refusal test

Slug: cli-no-mode-complete-forms
Model: not applicable — the change strengthens one test assertion and has no state or lifecycle.
Acceptance:
- .kogen/intents/cli-no-mode-complete-forms/acceptance.feature
- features/steps/cli-no-mode-complete-forms__steps.js

The "no mode" case of `TestStandaloneUsageRefusals` in `cmd/kogen-build/main_test.go` currently checks only that `build`, `resume` and `prepare-continuation` appear in the refusal message, so removing either `reconstruct` or `reconstruction` from the usage message would not fail it. Strengthen that case so the no-argument refusal message must contain `build` with `--slug`, `resume` with `--id`, `prepare-continuation` with `--binding`, `reconstruct` with `--evidence` and `--archive`, and `reconstruction` with `--item`. Only `cmd/kogen-build/main_test.go` changes; the CLI modes and the refusal wording in `cmd/kogen-build/main.go` stay as they are.

## Decisions
- The strengthened check stays in the existing "no mode" case of `TestStandaloneUsageRefusals` and keeps asserting the existing JSON usage refusal (exit 2, category `usage`, kind `invalid_arguments`) by extending that case's list of required substrings with the mode names and their distinguishing flags. Production code and refusal wording are not edited. (evidence: cmd/kogen-build/main_test.go; cmd/kogen-build/main.go) (source: request)
- Acceptance proves the strengthened test by mutation: in a scratch copy of the project, each supported form (one at a time) is deleted from `expectedForms`, and the `no_mode` subtest of `TestStandaloneUsageRefusals` must then fail; on the unmodified copy it must pass. Because `reconstruction` contains the text `reconstruct`, removing the `reconstruct` form is only detected through its `--evidence` and `--archive` flags, which is why the flags are part of the pinned contract. (evidence: cmd/kogen-build/main.go; cmd/kogen-build/main_test.go) (source: request)
- Only the substrings the request names are pinned, not the full usage sentence, so the refusal wording remains free to change. (assumption: the caller wants substring checks rather than an exact message comparison) (source: request)
- The strengthened check stays in the existing "no mode" case of TestStandaloneUsageRefusals, extending its required substrings with mode names and distinguishing flags; production code and refusal wording are not edited. (decision: D1, round 1) (evidence: cmd/kogen-build/main_test.go; cmd/kogen-build/main.go) (source: request)
- Acceptance proves the strengthened test by mutation: each supported form is removed from expectedForms in a scratch copy and the no_mode subtest must fail; unmodified it must pass. Removing reconstruct is detected only via --evidence/--archive since reconstruction contains the text reconstruct. (decision: D2, round 1) (evidence: cmd/kogen-build/main.go; cmd/kogen-build/main_test.go) (assumption: Ran go test of the no_mode subtest on a scratch copy with the reconstruct form removed: the current test still passed (probe observed by the session only).) (source: request)
- Only the substrings the request names are pinned, not the full usage sentence. (decision: D3, round 1) (assumption: The caller is assumed to want substring checks rather than an exact message comparison.) (source: request)

## Source comparison
- Addressed: the request's evidence that `expectedForms` lists five modes while the test checks three; the first Decision extends the check to all five modes and their required options, and every scenario row in `acceptance.feature` removes one mode.
- Addressed: the request's wrong-implementation (checking only the existing three modes); the Examples rows `reconstruct` and `reconstruction` fail on such a test, and the controls include that test.
- Omitted by scope: any change to CLI modes, argument parsing or refusal wording, per the request's out-of-scope line.

## Tests
- No-argument refusal message contains build/--slug, resume/--id, prepare-continuation/--binding, reconstruct/--evidence/--archive and reconstruction/--item: extend the "no mode" case in `cmd/kogen-build/main_test.go` (regression)
- The strengthened case fails when any one supported form is removed and passes on the current message: the scenarios run `TestStandaloneUsageRefusals/no_mode` on a scratch copy with each form removed in turn and unmodified (scenario)

## Feasibility
- none
