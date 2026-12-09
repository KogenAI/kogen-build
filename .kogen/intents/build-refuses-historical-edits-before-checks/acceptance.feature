Feature: Build refuses historical-file edits before any check runs
  This feature runs the real scripted native Build in a temporary repository that holds another Intent's folder and step files at its start commit.
  A check command appends a line to a marker file only once the candidate's app.txt is in place, so the marker shows whether a check ran on the candidate.
  A local Go fixture drives the Build with a scripted provider and makes no model call.

  Scenario: A candidate that edits a file inside another Intent's folder under .kogen/intents is refused before any check runs
    Given build-refuses-historical-edits-before-checks: the focused Go fixture is available
    When build-refuses-historical-edits-before-checks: I run the fixture test "TestAcceptanceEarlyHistoryEditInAnotherIntentFolder"
    Then build-refuses-historical-edits-before-checks: the fixture test passed

  Scenario: A candidate that edits a step driver named after another Intent in features/steps is refused before the maintained replay starts
    Given build-refuses-historical-edits-before-checks: the focused Go fixture is available
    When build-refuses-historical-edits-before-checks: I run the fixture test "TestAcceptanceEarlyHistoryEditOfAnotherIntentsStepDriver"
    Then build-refuses-historical-edits-before-checks: the fixture test passed

  Scenario: A candidate that deletes a historical step file is refused before the checks run
    Given build-refuses-historical-edits-before-checks: the focused Go fixture is available
    When build-refuses-historical-edits-before-checks: I run the fixture test "TestAcceptanceEarlyHistoryDeletionOfAHistoricalStepFile"
    Then build-refuses-historical-edits-before-checks: the fixture test passed

  Scenario: A candidate that only adds new files under .kogen/intents for its own Intent and new step files in features/steps passes the early check
    Given build-refuses-historical-edits-before-checks: the focused Go fixture is available
    When build-refuses-historical-edits-before-checks: I run the fixture test "TestAcceptanceEarlyHistoryAdditionsPassTheEarlyCheck"
    Then build-refuses-historical-edits-before-checks: the fixture test passed
