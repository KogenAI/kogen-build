# Use ordinary baseline cache repositories

Slug: build-use-ordinary-baseline-fixtures
Model: not applicable — only Git fixture setup changes; cache state and rules do not change
Acceptance:
- .kogen/intents/build-use-ordinary-baseline-fixtures/acceptance.feature
- features/steps/build-use-ordinary-baseline-fixtures__steps.js

In `build/baseline_cache_test.go`, replace the linked checkout fixtures in `TestBaselinePerBaseIdentity` and `TestBaselinePerBaseCustody` with ordinary disposable Git repositories. Use the existing named tests and report the outcomes through `go test ./build`. No implementation change outside this test fixture file: production identity, per-repository common-directory custody, cache trust, check policy and publication stay unchanged.

## Decisions
- In the custody test the first check executes and the repeat reuses the prior pass with unchanged tree, command and environment in one ordinary repository. Keep the same test executable and child-run environment; assert reuse without a fresh execution (decision: D2, round 1) (evidence: build/baseline_cache_test.go; build/baseline.go) (source: request)
- Keep the changed-input, invalid-record, concurrent-publication and private-record tests unchanged. The concurrent and broken-record probes continue to read the primary repository's cache; only redirect their checkout argument. Keep the other baseline cache tests intact (evidence: build/baseline_cache_test.go) (source: request)
- The baseline cache tests create no linked worktree. Remove both test-fixture `git worktree add` calls outright, without a fallback. The native Go tests still run through the configured Go check (decision: D4, round 1) (evidence: build/baseline_cache_test.go; .kogen/project.yaml) (source: request)
- Shaper choice for acceptance evidence only: the step harness sets `GIT_TRACE` to observe Git subprocess activity during the native Go run. This is not an interface or requirement on the delivered Go tests; acceptance checks the absence of linked worktree creation (evidence: build/baseline_cache_test.go; .kogen/project.yaml) (source: request)
- Compare distinct path spellings that reach the identity function unchanged and resolve to one ordinary repository; preserve all changed-input checks, including the child-binary check (decision: D5, round 1) (evidence: build/baseline_cache_test.go) (revises: D1 because a literal dot component is an example, not a required fixture mechanism) (source: request)
- A second ordinary repository with the same base commit and the same file content does not reuse the first repository's pass (decision: D7, round 1) (evidence: build/baseline_cache_test.go) (revises: D6 because the request specifies the negative outcome and the matched inputs, not extra fixture requirements) (source: request)

## Source comparison
- Addressed Request items 1–2: the identity and custody Decisions and the `Same-custody repeat reuses` and `Separate repository does not inherit` scenarios in `acceptance.feature` retain equal identity and same-custody reuse while requiring fresh evaluation across separate custody at the exact same base and content. The control overlays separately exercise path-sensitive identity, a non-reusing repeat and cross-custody reuse.
- Addressed item 3: the `Existing controls unchanged` scenario requires passing results from all named tests in `build/baseline_cache_test.go` and checks retained assertion blocks where a removed inline case would not disappear from the Go summary. The altered publication assertion is a counterexample.
- Superseded fixture only, per Details and item 4: the linked-checkout setup at `5e4b938`, lines 145–168 and 396–452, including the calls at 155 and 404, is replaced by the ordinary-repository fixtures. The `No linked worktrees` scenario rejects linked fixture creation. No production or configured-gate change is in scope.

## Tests
- Equivalent path spellings and changed identity inputs: update only the checkout fixture in `TestBaselinePerBaseIdentity` (integration)
- Same-custody repeat reuses while same-base separate custody runs fresh: update the repositories used by `TestBaselinePerBaseCustody` (integration)
- Tree change, invalid evidence, concurrent publication and private evidence stay covered: retain the original cases in `TestBaselineCacheTreeAndCustody`, `TestBaselinePerBaseIdentity` and `TestBaselinePerBaseCustody` (existing)
- Eligibility, failures and passing output are unaffected: retain `TestBaselinePerBaseEligibility`, `TestBaselinePerBaseFailures` and `TestBaselineComparisonPassingOutput` (existing)
- No linked worktree creation: observe the Git operations of the existing baseline cache tests during their verbose native Go run (scenario)

## Feasibility
- Go 1.27.2, Git 2.43.0 and Node 24.21.0 were available. All six named Go tests passed on `5e4b938` (exit 0); the traced run (exit 0) recorded both retired fixture calls. A narrower passing run without the two linked fixtures provides real runner output for observer qualification. `observer.json` retains those Go outputs and relevant Git trace prefixes without timestamps or temp paths. The targeted scratch custody run with a cache lookup that can read across custody failed at `independent repository reused`, confirming the negative control reaches the intended guard.
- evidence: {"id":"native-observer","kind":"observer","inputs":[".kogen/intents/build-use-ordinary-baseline-fixtures/observer.json","build/baseline_cache_test.go"],"observers":["features/steps/build-use-ordinary-baseline-fixtures__steps.js"],"checks":[{"name":"good","command":"node features/steps/build-use-ordinary-baseline-fixtures__steps.js good .kogen/intents/build-use-ordinary-baseline-fixtures/observer.json","exit":0,"output":"accepted\n"},{"name":"bad","command":"node features/steps/build-use-ordinary-baseline-fixtures__steps.js bad .kogen/intents/build-use-ordinary-baseline-fixtures/observer.json","exit":1,"output":"rejected\n"}]}
