Feature: Preserve review repairs when there is no valid verdict
  This feature uses node:assert/strict functions (assert.ok, assert.strictEqual, assert.match) in every Then step. A step never constructs an AssertionError or throws a plain Error to report a wrong result.

  Scenario: Invalid verdict keeps the repair
    When preserve-review-repairs-on-verdict-retry: the reviewer edits and submits invalid verdicts
    Then preserve-review-repairs-on-verdict-retry: the automatic fresh review sees "review repair" without a discard event
    Then preserve-review-repairs-on-verdict-retry: Verify passes on "review repair" before the fresh review starts

  Scenario: Interrupted review keeps the repair
    When preserve-review-repairs-on-verdict-retry: the reviewer edits and is interrupted and Build is explicitly resumed
    Then preserve-review-repairs-on-verdict-retry: the interruption leaves "review repair" uncommitted at the review-only checkpoint
    Then preserve-review-repairs-on-verdict-retry: the resume verifies and reviews "review repair" without repeating Shape or Build

  Scenario: Commit only after a valid verdict
    When preserve-review-repairs-on-verdict-retry: fresh reviews of a preserved repair approve and block in separate Builds
    Then preserve-review-repairs-on-verdict-retry: only a valid approval of the exact verified tree allows a commit
    Then preserve-review-repairs-on-verdict-retry: the blocking verdict leaves "review repair" uncommitted and names "fixture still has a substantive blocker"

  Scenario: Unrelated changes still refused
    When preserve-review-repairs-on-verdict-retry: an operator adds an unrelated change before automatic retry and before explicit resume in separate Builds
    Then preserve-review-repairs-on-verdict-retry: explicit resume refuses "unrelated.txt" without reviewing or committing it
    Then preserve-review-repairs-on-verdict-retry: automatic retry refuses "unrelated.txt" without reviewing or committing it
