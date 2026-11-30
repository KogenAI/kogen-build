# Protect the per-machine model lineup in Build

Slug: build-protect-local-model-lineup
Model: not applicable — this extends the Build's existing baseline guard to one more file and introduces no new Build state or transition
Acceptance:
- .kogen/intents/build-protect-local-model-lineup/acceptance.feature
- features/steps/build-protect-local-model-lineup__steps.js
- features/steps/build-protect-local-model-lineup__driver/lineup_test.go.txt

Treat the per-machine model lineup `.kogen/local/models.yaml` as protected configuration throughout a Build. If a Build tool (a file write, a shell command, a fixer or a hook) changes that file, the Build stops with the existing `candidate/baseline_changed` refusal naming `.kogen/local/models.yaml` before another verification pass, before review and before any commit. An unchanged per-machine lineup, or a checkout without one, lets the Build proceed exactly as today. The team lineup `.kogen/models.yaml` keeps the protection it already has.

Implementation stays in `build/build.go` with its regression coverage in `build/lineup_layout_test.go`. Out of scope: how per-machine model overrides are selected, the coordinator's `project.Baseline` contract, and any setting that would allow Build edits to configuration.

## Decisions
- A Build that changes `.kogen/local/models.yaml` (any byte, including a comment-only change, creating the file or removing it) is refused with `candidate/baseline_changed` naming that path; no verification pass, review or commit follows the change. (evidence: build/build.go) (source: request)
- Guarantee kept in the request's words: the per-machine lineup is protected throughout a Build, and the Build stops before further verification or landing if a Build tool changes it. The protection holds on a fresh Build and on a resumed one. (evidence: build/build.go; build/resume.go) (source: request)
- An unchanged per-machine lineup, including an absent one, never refuses a Build; a checkout with a valid local lineup lands as before. (evidence: build/lineup_layout_test.go; build/helper_test.go) (source: request)
- The team lineup `.kogen/models.yaml` keeps its existing protected-file behavior unchanged; it is not re-implemented. (evidence: build/build.go) (source: request)
- The coordinator's project baseline contract is kept as it is; the protection of the per-machine lineup lives in the Build (`build/build.go`). (evidence: build/build.go) (assumption: a Build started before this change is not required to be guarded after resuming; the request asks for protection throughout a Build that starts with this behavior) (source: request)
- No setting, flag or environment variable is added, and model-override selection is unchanged. (evidence: build/lineup_layout_test.go) (source: request)
- A Build that changes .kogen/local/models.yaml is refused with candidate/baseline_changed naming that path; no verification pass, review or commit follows. (decision: D1, round 1) (constraint: any byte change, creation or removal counts) (evidence: build/build.go) (source: request)
- Protect the per-machine lineup by recording its digest in the persisted BaselineDigests map without adding it to Baseline, and report it as changed from baselineDiff; coordinator baseline contract untouched. (decision: D2, round 1) (evidence: build/build.go; build/state.go; build/resume.go) (assumption: Checkpoints written before this change carry no digest and are not guarded on resume; a scratch overlay run showed the four scenarios passing with this guard.) (source: request)
- Team lineup protection stays as is via the coordinator baseline; no setting or override-selection change. (decision: D3, round 1) (evidence: build/build.go; build/lineup_layout_test.go) (source: request)
- A Build that changes .kogen/local/models.yaml (any byte, creation or removal) is refused with candidate/baseline_changed naming that path; no verification pass, review or commit follows the change. (decision: D4, round 1) (evidence: build/build.go) (source: request)
- Guarantee in the request's words: the per-machine lineup is protected throughout a Build, and the Build stops before further verification or landing if a Build tool changes it; holds on fresh and resumed Builds. (decision: D5, round 1) (evidence: build/build.go; build/resume.go) (source: request)
- An unchanged per-machine lineup, including an absent one, never refuses a Build. (decision: D6, round 1) (evidence: build/lineup_layout_test.go; build/helper_test.go) (source: request)
- The team lineup .kogen/models.yaml keeps its existing protected-file behavior unchanged. (decision: D7, round 1) (evidence: build/build.go) (source: request)
- The coordinator's project baseline contract is kept as it is; the protection of the per-machine lineup lives in the Build (build/build.go). (decision: D8, round 1) (evidence: build/build.go) (assumption: A Build started before this change is not required to be guarded after resuming.) (source: request)
- No setting, flag or environment variable is added, and model-override selection is unchanged. (decision: D9, round 1) (evidence: build/lineup_layout_test.go) (source: request)

## Source comparison
- Addressed: request evidence ev-cf97c815 names the follow-up that guards lineup files and observes that Build checks its baseline without the per-machine lineup; D1 to D5 close that gap for `.kogen/local/models.yaml`.
- Addressed: Acceptance 1 (a Build changing the local lineup is refused with the path named before another verification pass or commit) is covered by the first two scenarios: an in-Build `write_file` that adds only a YAML comment, and the verified checkpoint case where the file changes after the checkpoint and the Build resumes. Wrong implementation covered: no detection at all.
- Addressed: Acceptance 2 (an unchanged local lineup proceeds) is the third scenario, a valid local lineup with a normal landing. Wrong implementation covered: refusing every Build that has a local lineup.
- Addressed: Acceptance 3 (team lineup protection retained) is the fourth scenario: a shell edit to `.kogen/models.yaml` does not survive the Build. Wrong implementation covered: dropping the team guard while protecting the local file.
- Preserved: the verified checkpoint fixture and prior-Build guidance: valid local lineup fixture, report early Build termination instead of waiting for the checkpoint, change the local lineup after the checkpoint with a comment-only byte change, keep both positive controls.
- Omitted deliberately: selection of per-machine overrides, the coordinator baseline contract and any permission setting, all out of scope.

## Tests
- A Build whose tool changes the per-machine lineup stops with baseline_changed naming the path and lands nothing: add a regression in build/lineup_layout_test.go that starts from a valid local lineup, adds a YAML comment after the provider checkpoint (reporting early Build termination), resumes, and asserts the refusal, no new commit and no verification pass (regression)
- An unchanged per-machine lineup still lets the Build land: add the positive control in build/lineup_layout_test.go with the same valid local lineup (integration)
- The team lineup keeps its protected-file behavior: keep the existing team-lineup protection coverage and add a control in build/lineup_layout_test.go that a Build edit of `.kogen/models.yaml` does not survive (regression)

## Feasibility
- none
