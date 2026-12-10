# Rebase Builds onto a Moved Base

Slug: rebase-instead-of-baseline-changed
Model: .kogen/intents/rebase-instead-of-baseline-changed/model.qnt invariants=CandidatePreserved,LandingChecked seed=1 samples=100 steps=10
Acceptance:
- .kogen/intents/rebase-instead-of-baseline-changed/acceptance.feature
- features/steps/rebase-instead-of-baseline-changed__steps.js
- features/steps/rebase-instead-of-baseline-changed__driver/witness_test.go.txt
- features/steps/rebase-instead-of-baseline-changed__driver/observe.cjs
- features/steps/rebase-instead-of-baseline-changed__driver/control.cjs

When the base branch moves during an attempt, rebase the already-built candidate onto the new base and rerun the checks rather than discard the work. If the rebase conflicts, stop the attempt with a clear conflict reason, not baseline_changed. This addresses the reported three-hour Build lost after main moved; it applies to the active attempt, not merely a later manual resume. Preserve normal approved-contract, checkout and index custody and finishing safeguards.

## Decisions
- When the base branch moves during an attempt, Kogen rebases the candidate onto the new base and reruns only the checks, instead of discarding the build. (decision: D1, round 1) (evidence: build/movedbase.go) (source: request)
- If the rebase conflicts, the attempt ends with a clear conflict reason, not baseline_changed. (decision: D2, round 1) (evidence: build/movedbase.go) (source: request)
- Reuse the existing Git replay and native verification and finishing custody where applicable; do not restart builder work, and do not treat a green pass on the old tree as verification of the rebased tree. Preserve ordinary independent review and commit protections. (decision: D3, round 1) (evidence: build/movedbase.go; build/route.go; README.md) (source: request)
- The current head_moved guard for an active Build must not discard a clean replay solely because the destination advanced. Keep the existing protected-file baseline_changed guard for actual changes to the approved contract, not as the moved-base outcome. Update checks tied to head movement where their exact behavior changes; retain the distinct missing-HEAD and protected-write cases. (decision: D4, round 1) (evidence: build/build.go; build/blocker_test.go; build/review_lineup_test.go) (source: request)

- The witness uses check_log, KOGEN_ACTIVE_MOVE_MODE and KOGEN_ACTIVE_MOVE_REPORT only as private fixture plumbing; acceptance observes the landed tree, check execution and stop reason rather than requiring those names in product code. (decision: D5, round 1) (evidence: build/movedbase_resume_test.go) (source: request)

## Source comparison
- Addressed: request acceptance 1 and background are covered by the active Build CLI journey in Rebase on moved base, including moved-branch parent, preserved candidate and upstream, a fresh configured check, and no new builder round. The existing held-commit resume in build/movedbase.go is related but is not a substitute for the active attempt.
- Addressed: request acceptance 2 is covered by Conflicts still stop, requiring a non-success and an explicit conflict diagnostic rather than baseline_changed, with no candidate commit on the destination.
- Superseded: the active branch-movement stop in build/build.go is replaced for a clean moved-base replay. The actual approved-contract protection in the same file and the ordinary finishing protections remain; this is not permission to change frozen acceptance paths.
- The representative fixture moves main during the first review and uses real Git and the standalone build entry point with a local scripted provider. The observer control's conflict diagnostic is synthetic and qualifies assertion behavior only; it is not evidence that the current product already reports conflicts.

## Tests
- Clean moved base retains candidate work and reruns checks without another builder round: exercise the standalone Build against a real advancing Git branch (regression)
- Conflicting replay stops with a clear conflict reason: exercise the standalone Build against a conflicting Git advance (integration)

## Feasibility
- evidence: {"id":"witness-observer","kind":"observer","inputs":["features/steps/rebase-instead-of-baseline-changed__driver/witness_test.go.txt","features/steps/rebase-instead-of-baseline-changed__driver/control.cjs"],"observers":["features/steps/rebase-instead-of-baseline-changed__driver/observe.cjs"],"checks":[{"name":"good","command":"node features/steps/rebase-instead-of-baseline-changed__driver/control.cjs good","exit":0,"output":"observer good\n"},{"name":"bad","command":"node features/steps/rebase-instead-of-baseline-changed__driver/control.cjs bad","exit":1,"output":"observer bad rejected\n"}]}
