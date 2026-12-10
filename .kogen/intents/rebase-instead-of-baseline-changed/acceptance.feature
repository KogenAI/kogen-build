Feature: Rebase an active Build when its base moves

  Scenario: Rebase on moved base
    Given rebase-instead-of-baseline-changed: a Build with an independently advancing base
    When rebase-instead-of-baseline-changed: the base advances without a conflict during the Build
    Then rebase-instead-of-baseline-changed: the candidate lands on the moved base with fresh checks and no new builder round
      """
      {"app":"candidate\n","upstream":"upstream\n","check_log":["baseline:original","candidate:original","candidate:upstream"]}
      """

  Scenario: Conflicts still stop
    Given rebase-instead-of-baseline-changed: a Build with an independently advancing base
    When rebase-instead-of-baseline-changed: the base advances with a conflict during the Build
    Then rebase-instead-of-baseline-changed: the attempt stops with a clear conflict reason
