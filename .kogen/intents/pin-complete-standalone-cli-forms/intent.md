# Pin all five complete CLI forms in the usage test

Slug: pin-complete-standalone-cli-forms
Model: not applicable — the change strengthens one test assertion and has no state or lifecycle.
Acceptance:
- .kogen/intents/pin-complete-standalone-cli-forms/acceptance.feature
- features/steps/pin-complete-standalone-cli-forms__steps.js

The "no mode" case of `TestStandaloneUsageRefusals` in `cmd/kogen-build/main_test.go` currently checks loose fragments: the mode words and some option names appear anywhere in the refusal message. Replace that case's required substrings with the five complete existing forms, each with its required options, so that the no-argument refusal message must contain all of:

- `build --project <checkout> --slug <slug>`
- `resume --project <checkout> --id <build-id>`
- `prepare-continuation --project <checkout> --id <build-id> --binding <file>`
- `reconstruct --project <checkout> --evidence <file> --archive <absolute-new-directory>`
- `reconstruction --project <checkout> --item <queue-item-id>`

Each form is asserted independently and as one contiguous string, so the `reconstruct` form is not satisfied by the `reconstruction` form (which contains the word `reconstruct`), and an option that appears in a different mode's form does not satisfy the intended form. Only `cmd/kogen-build/main_test.go` changes, and the resulting file is the Git blob `c23d6d672be36f97431340be152607ca56e07536`. The refusal's exit status 2, its category `usage`, its kind `invalid_arguments`, the production wording (`expectedForms` in `cmd/kogen-build/main.go`) and all CLI behavior stay as they are. Nothing in the real checkout's production files is edited by the tests; negative controls run on a scratch copy.

## Decisions
- The strengthened check stays in the existing "no mode" case of `TestStandaloneUsageRefusals` and keeps its existing assertions of exit status 2, category `usage` and kind `invalid_arguments`; only that case's list of required substrings is replaced by the five complete forms listed above. Production code and refusal wording are not edited. (evidence: cmd/kogen-build/main_test.go; cmd/kogen-build/main.go) (source: request)
- The resulting `cmd/kogen-build/main_test.go` must hash to the Git blob `c23d6d672be36f97431340be152607ca56e07536`, and `cmd/kogen-build/main.go` must stay byte-identical to HEAD. (decision: D2, round 1) (evidence: cmd/kogen-build/main_test.go; cmd/kogen-build/main.go) (source: request)
- Acceptance proves the strengthened test by mutation in a scratch copy of the project: on the unmodified copy the `no_mode` subtest passes; when any one of the five forms is removed from `expectedForms`, or one option is moved from its form to a different mode's form (so the option still appears in the message but not in its own form), the `no_mode` subtest fails. Removing the `reconstruct` archive form is thereby covered both as a whole-form removal and as removal of its `--archive` option. The real production file is never touched, so there is nothing to restore. (decision: D3, round 1) (evidence: cmd/kogen-build/main.go; cmd/kogen-build/main_test.go) (assumption: Confirm that mutating a scratch copy satisfies the request's negative control and restore step, since the checkout itself stays unmodified.) (source: request)
- Strengthen only the no mode case of TestStandaloneUsageRefusals with the five complete forms as contiguous substrings; main.go untouched; test blob c23d6d67... (decision: D1, round 1) (constraint: only cmd/kogen-build/main_test.go changes) (constraint: main.go byte-identical to HEAD) (evidence: cmd/kogen-build/main_test.go; cmd/kogen-build/main.go) (assumption: Probes observed by the session only: git apply of the correct patch onto HEAD main_test.go yields blob c23d6d672be36f97431340be152607ca56e07536.) (source: request)

## Source comparison
- Addressed: the exact corrected no-argument assertions of the reference delta (commit ed75cd8005270f28083826292281dcb275e44212) for the five complete forms with required options; the first scenario pins the resulting blob, and the Examples rows cover each form's removal and each option's displacement to another mode.
- Addressed: "reconstruct form must not be satisfied by the reconstruction form" — the `reconstruct` and `reconstruction` removal rows, and the `--evidence`, `--archive` and `--item` move rows.
- Addressed: "an option on a different mode must not satisfy the intended form" — the move rows.
- Addressed: preserving the existing failure status, code, production wording and behavior — the first scenario checks `cmd/kogen-build/main.go` is unchanged and the unmodified `no_mode` subtest passes.
- Omitted by scope: the request's preservation of the signed Kogen commit, its trailer and Intent files, and the prohibition of publication, force-push and deploy; these are Kogen's own process and are not changed by this Intent. The adjacent reference patch file is not added to Git.

## Tests
- No-argument refusal message contains each of the five complete forms with its required options: replace the "no mode" case's required substrings in `cmd/kogen-build/main_test.go` (regression)
- The strengthened case passes on the real message and fails when any form is removed or an option is moved to another mode: scenarios run `TestStandaloneUsageRefusals/no_mode` on a scratch copy unmodified and with each mutation (scenario)
- The test file is exactly the reference blob and the production file is unchanged: scenario hashes both files (scenario)

## Feasibility
- none
