# Add stale continuation plan regression test

Slug: continuation-stale-plan-regression
Model: not applicable — the change adds one test to an existing test file and changes no production state or rules
Acceptance:
- .kogen/intents/continuation-stale-plan-regression/acceptance.feature
- features/steps/continuation-stale-plan-regression__steps.js

This Intent adds a model-free regression test to `build/continuation_test.go`. A continuation plan is prepared for an interrupted Build. A tracked candidate file then changes, so the prepared plan is stale. The test calls `ExecuteContinuation` with a fresh binding and an admission callback that records whether it ran. The call must be refused before the callback runs, before a new run is created and before any provider request. The test asserts the refusal, the callback count, the run count and the provider-call count explicitly, using the existing helpers and conventions of that file. The only file changed is `build/continuation_test.go`. Continuation authorization, locking and resume behavior are not changed, and nothing is removed or replaced; the existing tests in the file stay.

## Decisions
- The new test is a new top-level `Test` function in `build/continuation_test.go` that prepares a plan, changes the tracked candidate file `app.txt`, executes with a fresh binding and a counting admission callback, and asserts: the call is refused (exit code 1 and a non-nil error naming the changed candidate file), the callback ran 0 times, the number of run directories is unchanged, and the provider call count is unchanged. The stale plan must be refused before the callback, before creating a new run, and before any provider request. (evidence: build/continuation_test.go; build/continuation.go; build/resume.go) (source: request)
- The test reuses the file's existing setup: `newEnv`, `interruptedAtRequest`, `session`, `deps`, `runIDs`, `prov.count`, `e.write` and the `ResumeInput`/`ContinuationBinding` literals of `TestContinuationRequiresFreshAdmission`. The test is model-free: it adds no helper and no dependency. (evidence: build/continuation_test.go) (source: request)
- Only `build/continuation_test.go` changes. Production code in `build/continuation.go` and `build/resume.go` (authorization, locking, resume) is not edited. Kogen Verify initializes a new Git repository whose HEAD and index are the complete candidate, so a diff against scratch HEAD cannot establish the candidate's product diff. The product diff (only `build/continuation_test.go`, outside this Intent's own files) is therefore checked against ordinary GitHub upstream Git history during final verification, on the current upstream. The acceptance scope step stays as a worktree-hygiene check against whatever HEAD the run has; it is not the scope proof. (constraint: no other tracked file may differ from current upstream) (evidence: build/continuation.go; build/resume.go) (source: request)
- The existing tests are frozen by name from the verified current upstream blob of `build/continuation_test.go`: `TestContinuationRemainingWork`, `TestContinuationRequiresFreshAdmission` and `TestContinuationUnknownCheckpointFacts`. Acceptance requires all three still present. They are not read from `HEAD:build/continuation_test.go`, which in Verify is the candidate. (decision: correction 1) (evidence: build/continuation_test.go) (source: request)
- Acceptance cannot name the new test, because the Build chooses its name. It discovers the added top-level `Test` functions by comparing the current file's top-level `Test` names with the three frozen upstream names, runs exactly those with `go test ./build -run`, and requires at least one and all to pass. It then runs them unchanged against two temporary production mutations applied through a Go overlay (admission callback invoked before the evidence check; stale plan no longer refused) and requires an added test to fail with its own assertion. The checkout is not edited. (decision: D4, round 1; correction 1) (evidence: build/continuation.go; build/continuation_test.go) (assumption: the user accepts mutation overlays of build/continuation.go in a temporary Go overlay as the proof that the regression test detects the stale-plan guarantee) (source: request)
- Mutation overlays are anchored to current text of build/continuation.go; a missing anchor fails with a clear message. (decision: D2, round 1) (evidence: build/continuation.go) (source: request)
- Before running Build, the corrected Intent needs a fresh exact native approval on current upstream; the original request binding is retained. (source: request)

## Source comparison
- Addressed (correction): added-test discovery no longer uses `HEAD:build/continuation_test.go`; the three upstream test names are frozen in the steps and scenario 1 requires them all present. Added tests are the current top-level `Test` functions outside those names; they and both wrong-behavior overlays run unchanged (scenarios 1-4).
- Addressed (correction): the product diff is checked against ordinary GitHub upstream history in final verification, since scratch HEAD is the candidate; the HEAD-relative acceptance step remains only a hygiene check.
- Addressed (correction): fresh exact native approval on current upstream is required before Build; the original request binding is retained.
- Addressed: regression test for a stale prepared plan after a tracked candidate file changes; fresh binding and counting admission callback; refusal before the callback, a new run and any provider request, with explicit assertions (scenarios 2, 3, 4). Same regression assertions retained.
- Addressed: only `build/continuation_test.go` changes; authorization, locking and resume stay unchanged.
- Omitted/conflicting/superseded: none beyond the HEAD-based discovery, superseded by the frozen names.

## Tests
- A stale prepared plan is refused before the admission callback, before a new run and before any provider request: the new `Test` function in `build/continuation_test.go`, asserting refusal, callback count 0, unchanged run count and unchanged provider-call count (regression)
- Existing continuation tests keep passing unchanged: `TestContinuationRemainingWork`, `TestContinuationRequiresFreshAdmission` and `TestContinuationUnknownCheckpointFacts` (existing)

## Feasibility
- none
