# Continue Build with an authorized corrected tree

Slug: resume-with-authorized-corrected-candidate
Model: not applicable — the continuation is a linear sequence of custody checks followed by the existing verify, review and commit routing; no new interacting state machine is introduced
Acceptance:
- .kogen/intents/resume-with-authorized-corrected-candidate/acceptance.feature
- features/steps/resume-with-authorized-corrected-candidate__steps.js
- features/steps/resume-with-authorized-corrected-candidate__driver/run.cjs
- features/steps/resume-with-authorized-corrected-candidate__driver/fixture_test.go.txt

This Intent adds a native, custody-preserving continuation to the kogen-build component for a stopped Build whose outcome is `no_progress`: the implementation in the saved candidate needs a correction, the checkout now holds a corrected candidate under the same approved Intent, and plain Resume refuses it because the candidate tree changed. The continuation is a separate, explicit operation; plain Resume, definite commit-failure Resume, already-landed handling, other stop reasons and protected-contract Recover keep their existing behavior. Nothing is removed or replaced. The scope is the `build` package of kogen-build (and its README); Studio approval routing, hold release, the assembled `kogen` CLI and the other components are untouched, and no historical Build is used as a test.

Interface (typed library entry points on `build.ResumeInput`, beside `PrepareContinuation` and `ExecuteContinuation`; no standalone CLI mode and no setting is added):

```go
type CorrectionPlan struct { // JSON keys are the snake_case of each field
	BuildID, Slug, Root, Start, Stage, HeldReason                    string
	CheckpointSHA256, ApprovalSHA256, ContractSHA256                 string
	SavedCandidateTree, CorrectedTree                                string
	ChangedPaths                                                     []string // saved candidate to corrected tree, never nil
}
func (in ResumeInput) PrepareCorrection(ctx context.Context, s *sys.Session) (CorrectionPlan, error)
func (in ResumeInput) ExecuteCorrection(ctx context.Context, s *sys.Session, plan CorrectionPlan) (int, error)
```

`PrepareCorrection` is model-free and has no effect: no run, provider request, check, checkout write or commit. It returns the plan even on refusal, with `HeldReason` holding the refusal detail (empty when the correction is acceptable) and a non-nil error that is the same structured refusal; known saved identities are still filled. A Build that did not stop as `no_progress` is refused already at preparation. `SavedCandidateTree` is the checkpoint's saved candidate tree, `CorrectedTree` is the checkout's current candidate tree computed with private Git objects, `ChangedPaths` lists the paths between them. `ExecuteCorrection` takes the ordinary Build lock, re-observes everything, refuses before any effect unless the re-observed plan equals `plan` exactly, then starts one new run bound to the original Build and runs fresh setup, the whole original acceptance, every configured check and the model gate on the corrected tree, a fresh independent review, verification of any review repair, and the commit. It returns the phase exit code (0 landed, 1 refusal or stop) and an error for a refusal or stop.

## Decisions
- The continuation is a new explicit operation, `PrepareCorrection` and `ExecuteCorrection` on `ResumeInput`; plain Resume still refuses a changed candidate tree and never infers correction authority. No CLI mode, flag, environment variable or setting is added. (decision: D1, round 1) (evidence: build/resume.go; build/continuation.go; cmd/kogen-build/main.go; README.md) (assumption: the user accepts a typed library entry point, like the existing continuation adapter, as the native explicit operation; the standalone CLI and the assembled kogen consumer are a separate integration) (source: request)
- Only a Build whose recorded outcome (`result.json`) is `no_progress` is accepted. Every other stop reason (interrupted, usage limit, review blocked or review-only, commit failed, protected blocker, landed) is refused by this operation, already at preparation, and keeps its existing Resume or Recover behavior. (decision: D2, round 1) (evidence: build/stop.go; build/noprogress.go; build/resume.go) (source: request)
- The same native preflight validates custody and is reused, not reimplemented: original Build ID, checkpoint (exact bytes, bound by `CheckpointSHA256`), start commit equals HEAD, exact saved approval bytes, protected baseline file digests and configuration, saved Intent text, checkout identity and run/index paths, and staged index custody including the allowed stat-cache refresh. Only the saved-candidate-tree equality check is replaced by the correction rules below. (decision: D3, round 1) (evidence: build/resume.go; build/continuation.go) (source: request)
- Never infer authority to edit an approved Intent or protected acceptance: a change to any protected-baseline path (the Intent's own files, its acceptance feature and step files, `.kogen/project.yaml`, `.kogen/models.yaml`) is refused through this operation. Protected-contract recovery stays on `recover`. (decision: D4, round 1) (evidence: build/resume.go; build/recover.go) (source: request)
- Unrelated work is refused: a correction whose changed paths include any path under `.kogen/` outside the ignored `.kogen/local/` state is refused, as is any change to staged index content or to HEAD. Any other path the corrected candidate edits is an in-scope correction. (decision: D5, round 1) (evidence: build/resume.go; build/helper_test.go) (assumption: the user accepts this definition of unrelated files — anything under `.kogen/` outside `.kogen/local/` — because the repository has no declared per-Intent file scope) (source: request)
- Every refusal happens before the checkout is modified, a run is created, a check runs or a provider request is made, and leaves the original run directory (checkpoint, result, evidence, index backup) byte-identical. (decision: D6, round 1) (evidence: build/resume.go; build/resume_test.go) (source: request)
- Run fresh setup and the full original acceptance and configured checks on the corrected tree. No earlier green pass or check ledger entry of another tree authorizes anything: a corrected candidate that fails any original scenario or configured check stays uncommitted (edits left in place, HEAD unchanged, no review started, no builder or other provider request), even if an earlier tree passed that check. The continuation does not start builder rounds. (decision: D7, round 1) (evidence: build/checkreuse.go; build/builder.go; build/resume.go) (assumption: a red corrected candidate stops the continuation instead of re-entering the builder, because the correction is the external authorized work) (source: request)
- A fresh independent review of the corrected tree is always run, and any review repair is verified again in full before commit. Only the exact tree that passed verification and independent review is committed; the commit message, trailer and signing behave as in an ordinary landed Build. (decision: D8, round 1) (evidence: build/commit.go; build/route.go; build/review_test.go) (source: request)
- The original checkpoint, failed attempt, candidate evidence and run directory are preserved unchanged; the continuation runs as a new run whose record names the original Build ID and the corrected tree, as Resume does with its parent link. (decision: D9, round 1) (evidence: build/resume.go; build/core_run.go) (source: request)
- The continuation is bound to the prepared correction: if the checkpoint, approval, checkout candidate tree or any plan field differs at execution, including a substituted or unknown corrected tree, it is refused before effects. A completed continuation is never repeated: executing the same plan again after landing creates no further commit, no new run and no provider request. (decision: D10, round 1) (evidence: build/continuation.go; build/continuation_test.go) (source: request)
- Tests use isolated repositories and scripted providers only, with no paid provider call and no live Build: the acceptance fixture is a Go test copied into the `build` package for the run, like the existing continuation adapter acceptance. (decision: D11, round 1) (evidence: build/helper_test.go; build/noprogress_test.go; build/review_test.go) (source: request)
- The README documents the two entry points beside the existing continuation section. A separate assembled Kogen consumer, Studio approval routing and the held Build are outside this Intent; the implemented source commit and the exact component checks are recorded at delivery. (decision: D12, round 1) (evidence: README.md) (source: request)
- Shaper-chosen names for the new code, not stated by the request: the type `CorrectionPlan` with fields `SavedCandidateTree` and `CorrectedTree` (and the others listed in the Interface), and the methods `PrepareCorrection` and `ExecuteCorrection`. The acceptance fixture compiles against exactly these names; the observable behavior, not the names, is what the scenarios' steps state. (decision: D13, round 1) (evidence: build/continuation.go) (assumption: the user accepts these Shaper-chosen Go names, modelled on the existing `ContinuationPlan`, `PrepareContinuation` and `ExecuteContinuation`) (source: request)

## Source comparison
- addressed: bind original Build ID, checkpoint, start commit, exact approval and protected baseline to the saved and corrected candidates; accept the correction only through an explicit operation; preserve the original run; record provenance and new tree — scenarios 1, 2 and 5 (D1, D3, D6, D9, D10).
- addressed: refuse changed approval, checkpoint, protected baseline, start commit, index custody and unrelated work, never inferring authority over the Intent or protected acceptance — scenarios 2 and 4 (D3, D4, D5, D6).
- addressed: fresh setup, the full original acceptance and configured checks, fresh independent review, reverified review repair, commit of only the exact reviewed tree — scenarios 1 and 3 (D7, D8).
- addressed: old green evidence cannot authorize; a failing corrected candidate remains uncommitted — scenario 3.
- addressed: changed or substituted tree after preparation refused, repeat creates no second commit — scenario 5 (D10).
- addressed: retain the existing behavior for other stop reasons, ordinary unchanged-tree Resume, definite commit-failure Resume and already-landed handling — scenario 6 runs the existing tests by name.
- omitted by request: Studio approval routing, hold release, the held Shaping Build 02fcd759 and any old approval proposal; the assembled kogen CLI consumer; coordinated contract changes in kogen-coordinator, kogen-verification and kogen-review are not required because the existing Build, verification and review contracts support the requirements.
- literals chosen by the Shaper, not stated by the request: the names in D13 and the definition of unrelated files (D5).

## Tests
- A corrected candidate of a no_progress Build lands after fresh setup, full acceptance and checks and a fresh independent review, committing exactly the prepared corrected tree while the original run stays byte-identical: fixture case `lands` through the real entry points (scenario)
- Changed approval, checkpoint, start commit, protected baseline, staged index or unrelated file refuses before any effect: fixture case `custody`, before and after preparation (integration)
- A corrected candidate failing a configured check or an acceptance scenario stays uncommitted and a review repair is verified again before commit: fixture case `old-green` (integration)
- A correction editing the Intent, its feature or its step file is refused: fixture case `protected` (integration)
- A substituted, unknown or changed corrected tree is refused and a repeated completed continuation creates no commit, run or request: fixture case `bound` (integration)
- Other stop reasons are refused by the continuation and ordinary Resume, commit-failure Resume and already-landed handling keep their tests: fixture case `stop-reason` plus the named existing tests (existing)

## Feasibility
- none
