# Emit the Shape revision command after Build

Slug: recover-advises-shape-revision
Model: not applicable — the change is one line of printed guidance after a recovery that already finished; it owns no state and has no interacting transitions
Acceptance:
- .kogen/intents/recover-advises-shape-revision/acceptance.feature
- features/steps/recover-advises-shape-revision__steps.js
- features/steps/recover-advises-shape-revision__driver/run.cjs
- features/steps/recover-advises-shape-revision__driver/fixture_test.go.txt

On successful blocked-Build recovery (`kogen intent recover`, `build.Recover`), the guidance now advises revising the Intent through Shape instead of through standalone Refine. The line that today reads `kogen intent refine <slug> <full-sha256> '<correction-file>' --project '<checkout>'` is replaced by exactly `kogen intent shape <slug> '<correction-file>' --revise <full-sha256> --project '<checkout>'`, where `<full-sha256>` is the original approved full contract hash that the recovery already prints today, and the correction file path and the checkout are quoted by the existing `shellQuote`. The standalone `kogen intent refine` command is removed from the output completely, with no alias.

The implementation changes only `build/recover.go` and the existing model-free recovery regression `TestRecoveryArchivesRawFilteredBinaryModeSymlinkAndDeletedPathsWithoutIndexOrIgnoredChanges` in `build/recover_test.go`, which must assert the complete emitted line (the exact original hash and both shell-quoted paths) and that the old standalone command is absent, replacing its current `kogen intent refine fixture ` assertion. Everything else is kept unchanged: the archive and manifest, cleanup and restoration, the checkout index and ignored files, failure and terminal behavior, the fresh exact approval guidance and the `kogen intent build --context` guidance. The signed source baseline is `82f827ae5ab9602dd050e245f168b62e282e804f`. This component change contains no CLI edits, component adoption, release or deployment; the Kogen CLI companion migration and installed Shaping acceptance belong to the separate paired delivery.

## Decisions
- The printed line is exactly `kogen intent shape <slug> '<correction-file>' --revise <full-sha256> --project '<checkout>'`, printed at the position where the standalone refine line is printed today, so the Preserved line, then the shape line, then the existing review, approve, approve, start-a-FRESH-Build and build-with-context lines follow in that order. (evidence: build/recover.go; build/recover_test.go) (source: request)
- `<full-sha256>` is the same original approved full contract hash the recovery prints today (the `sha256` of the approval saved in the checkpoint), unabbreviated; the correction file is `<output>/correction.md` and both it and the checkout go through the existing `shellQuote` (single quotes), with no new quoting helper. (decision: D2, round 1) (evidence: build/recover.go; build/util.go) (source: request)
- The standalone `kogen intent refine` command is removed from the recovery output completely; no alias, second line or compatibility form remains. (decision: D3, round 1) (evidence: build/recover.go) (source: request)
- Only `build/recover.go` and the existing recovery regression in `build/recover_test.go` change; archive, manifest, cleanup, restoration, index, ignored files, refusal and terminal behavior, approval guidance and the build `--context` guidance keep their current behavior, and a refused recovery prints no shape command because the line is printed only after cleanup succeeds. (decision: D4, round 1) (evidence: build/recover.go; build/recover_test.go) (source: request)
- Acceptance drives the real native `Recover` over a real blocked Build with a scripted provider by copying a Go fixture test into the `build` package for the run, like the existing custody acceptance, because the behavior is printed command-line guidance and the existing Go recovery harness is the repository's boundary for it; the fixture reads the expected hash from the saved approval file rather than from the recovery output. (decision: D5, round 1) (evidence: build/recover_test.go; build/helper_test.go) (source: request)
- The Go recovery tests and the independent Review of the signed component source are the ordinary Build gates (configured `go-test` check and review); no extra mechanism is added for them. (decision: D6, round 1) (evidence: .kogen/project.yaml) (source: request)
- Recovery prints exactly `kogen intent shape <slug> '<correction-file>' --revise <full-sha256> --project '<checkout>'` in place of the standalone refine line, with the same full approved hash and existing shellQuote, and no refine alias remains. (decision: D1, round 1) (constraint: only build/recover.go and the existing recovery regression change) (constraint: archive, cleanup, index, refusal, approval and build --context guidance unchanged) (evidence: build/recover.go; build/recover_test.go; build/util.go) (assumption: A scratch copy outside the checkout with the correct patch passed all four fixture cases and the unchanged tree failed all four; each of four wrong overlays was rejected by its named case (a probe in this session, not retained by Kogen).) (source: request)

## Source comparison
- addressed: print `kogen intent shape <slug> '<correction-file>' --revise <full-sha256> --project '<checkout>'` after successful recovery, with the original full hash and existing shell quoting — scenario 1 (D1, D2).
- addressed: the old standalone `kogen intent refine` output is absent — scenario 2 (D3).
- addressed: the recovery regression asserts the complete line with exact hash and both quoted paths and the absence of the old command — Tests line 1 (D1, D2, D3).
- addressed: archive and manifest, cleanup and restoration, index and ignored files, refusal/terminal behavior, fresh exact approval and `intent build --context` guidance are kept — scenarios 3 and 4 (D4).
- addressed: native Go recovery tests and independent Review of the signed component source — ordinary Build checks and Review (D6).
- omitted by request: any CLI edit, component adoption, release, deployment, caller migration and installed Shaping acceptance; the Build pin for the Kogen CLI companion is a delivery matter outside this change.
- conflicting/superseded: the signed baseline `82f827ae5ab9602dd050e245f168b62e282e804f` printed standalone `kogen intent refine`; this change supersedes that output.

## Tests
- The recovery prints the complete shape revision line with the exact original hash and both shell-quoted paths, and the standalone refine command is absent: extend `TestRecoveryArchivesRawFilteredBinaryModeSymlinkAndDeletedPathsWithoutIndexOrIgnoredChanges` in `build/recover_test.go`, replacing its refine assertions (integration)
- Archive, manifest, cleanup, restoration, index and ignored files, approval and build `--context` guidance remain: the same existing recovery regression and the other existing `TestRecovery*` tests unchanged (existing)
- A refused recovery, such as a second recovery of the same Build, prints no shape revision: existing `TestARecoveredBlockerCannotBeResumedAndRecoversOnlyOnce` unchanged (existing)
- The printed shape line, absence of refine, ordered guidance and kept custody through the native Recover: acceptance scenarios 1 to 4 (scenario)

## Feasibility
- none
