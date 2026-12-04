Feature: Build gives an invalid review up to three automatic fresh reviews
  This feature drives the real Build with the real reviewer against a scripted provider. Each case reads the run events and the Build exit.

  Scenario: Up to three automatic fresh reviews
    Given build-review-invalid-gets-three-fresh-reviews: the native fixture harness is available
    Then build-review-invalid-gets-three-fresh-reviews: the Build continues past two invalid reviews without a resume and lands after the third review approves

  Scenario: The allowance is bounded and keeps the checkpoint
    Given build-review-invalid-gets-three-fresh-reviews: the native fixture harness is available
    Then build-review-invalid-gets-three-fresh-reviews: the Build stops at the review-only checkpoint after the fourth invalid review

  Scenario: A valid changes verdict goes to repair as before
    Given build-review-invalid-gets-three-fresh-reviews: the native fixture harness is available
    Then build-review-invalid-gets-three-fresh-reviews: a changes verdict from the fresh review blocks the Build as before with no further automatic review

  Scenario: The reviewer's uncommitted edits are still discarded between retries
    Given build-review-invalid-gets-three-fresh-reviews: the native fixture harness is available
    Then build-review-invalid-gets-three-fresh-reviews: every fresh review starts from the exact green tree and each discard is logged

  Scenario: An invalid review is never an approval
    Given build-review-invalid-gets-three-fresh-reviews: the native fixture harness is available
    Then build-review-invalid-gets-three-fresh-reviews: every approve in the log comes from a valid review and an invalid review never lands the Build
