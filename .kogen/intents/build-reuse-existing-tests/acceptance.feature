Feature: Teach Builds to reuse existing tests
  This feature checks that the shared Build brief tells a fresh native or external builder to change existing code and its owning tests in place, and that the finish route still gates the commit.
  A local Go fixture runs the real scripted native Build and a fake external Claude process in temporary repositories. It makes no model call.

  Scenario: The native builder brief states how to change existing code and tests
    Given build-reuse-existing-tests: the focused Go fixture is available
    When build-reuse-existing-tests: I run the fixture test "TestAcceptanceReuseNativeBriefStatesTheGuidance"
    Then build-reuse-existing-tests: the fixture test passed

  Scenario: The external builder prompt states the same guidance
    Given build-reuse-existing-tests: the focused Go fixture is available
    When build-reuse-existing-tests: I run the fixture test "TestAcceptanceReuseExternalPromptStatesTheSameGuidance"
    Then build-reuse-existing-tests: the fixture test passed

  Scenario: The finish route still gates the commit on a red required check
    Given build-reuse-existing-tests: the focused Go fixture is available
    When build-reuse-existing-tests: I run the unchanged existing tests "TestExternalFinishClaimOnARedTreeGetsFeedbackNotACommit" and "TestRedVerificationIsFedBackToTheSameBuilderAndRepaired"
    Then build-reuse-existing-tests: the fixture test passed
