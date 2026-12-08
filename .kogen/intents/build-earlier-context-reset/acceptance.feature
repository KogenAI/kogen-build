Feature: The native builder's context is trimmed at half of the old threshold
  This feature runs a real native Build against a scripted provider in a local Go fixture. It makes no model call.

  Scenario: A maintainer runs a native Build whose context grows past half of the old threshold
    Given build-earlier-context-reset: the focused Go fixture is available
    When build-earlier-context-reset: I run the fixture test "TestEarlierResetTrimsAtHalfTheOldThreshold"
    Then build-earlier-context-reset: the fixture test passed

  Scenario: A maintainer inspects the request sent right after a trim
    Given build-earlier-context-reset: the focused Go fixture is available
    When build-earlier-context-reset: I run the fixture test "TestRequestAfterTheTrimKeepsIntentFeedbackAndWrittenFiles"
    Then build-earlier-context-reset: the fixture test passed

  Scenario: A maintainer runs a long native Build
    Given build-earlier-context-reset: the focused Go fixture is available
    When build-earlier-context-reset: I run the fixture test "TestALongBuildIsNotStoppedByATurnLimit"
    Then build-earlier-context-reset: the fixture test passed
