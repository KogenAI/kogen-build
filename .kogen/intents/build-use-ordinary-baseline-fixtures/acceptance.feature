Feature: Baseline cache tests use ordinary disposable Git repositories
  This feature keeps the same-repository and separate-repository cache cases
  without creating a linked checkout. All four outcomes use the same native run.

  Background:
    When build-use-ordinary-baseline-fixtures: I run the selected baseline cache tests with go test -count=1 -v and Git tracing

  Scenario: Same-custody repeat reuses
    Two distinct path spellings of one ordinary repository have equal identity.
    The first check executes; a repeat with unchanged tree, command and environment reuses the prior pass.
    Then build-use-ordinary-baseline-fixtures: "TestBaselinePerBaseIdentity, TestBaselinePerBaseCustody" each pass in the Go output
    And build-use-ordinary-baseline-fixtures: the run creates no linked worktrees

  Scenario: Separate repository does not inherit
    The second ordinary repository is at the same base commit and has the same file content.
    Its check must execute fresh without reusing the first repository's pass.
    Then build-use-ordinary-baseline-fixtures: "TestBaselinePerBaseCustody" each pass in the Go output
    And build-use-ordinary-baseline-fixtures: the run creates no linked worktrees

  Scenario: Existing controls unchanged
    The changed-input, invalid-record, concurrent-publication and private-record controls remain intact.
    Then build-use-ordinary-baseline-fixtures: "TestBaselineCacheTreeAndCustody, TestBaselinePerBaseEligibility, TestBaselinePerBaseIdentity, TestBaselineComparisonPassingOutput, TestBaselinePerBaseFailures, TestBaselinePerBaseCustody" each pass in the Go output
    And build-use-ordinary-baseline-fixtures: the original cache control assertions are unchanged
    And build-use-ordinary-baseline-fixtures: the run creates no linked worktrees

  Scenario: No linked worktrees
    Then build-use-ordinary-baseline-fixtures: the run creates no linked worktrees
