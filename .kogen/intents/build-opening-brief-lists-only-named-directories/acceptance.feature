Feature: A smaller opening brief for the builder
  This feature makes the builder's opening brief list only the paths the Intent names and point at the README instead of carrying its text.
  A local Go fixture builds a small repository, composes the real builder brief and inspects it. It makes no provider or model call.

  Scenario: A maintainer starts a Build whose Intent names the directory `build`
    Given build-opening-brief-lists-only-named-directories: the focused Go fixture is available
    When build-opening-brief-lists-only-named-directories: I run the fixture test "TestOpeningBriefListsOnlyTheNamedDirectory"
    Then build-opening-brief-lists-only-named-directories: the fixture test passed

  Scenario: A maintainer starts a Build in a repository with a README
    Given build-opening-brief-lists-only-named-directories: the focused Go fixture is available
    When build-opening-brief-lists-only-named-directories: I run the fixture test "TestOpeningBriefPointsAtTheReadme"
    Then build-opening-brief-lists-only-named-directories: the fixture test passed

  Scenario: A maintainer starts a Build whose Intent names a file that exists
    Given build-opening-brief-lists-only-named-directories: the focused Go fixture is available
    When build-opening-brief-lists-only-named-directories: I run the fixture test "TestOpeningBriefListsTheNamedFile"
    Then build-opening-brief-lists-only-named-directories: the fixture test passed
