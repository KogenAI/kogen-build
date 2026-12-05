Feature: Continue a reviewed Build after main moves

  Background:
    Given continue-reviewed-build-after-main-moves: an approved fixture with a configured check and acceptance
    When continue-reviewed-build-after-main-moves: a Build is held at landing, main advances cleanly, and the operator resumes it

  Scenario: A landing-held Build whose destination moved with a clean rebase continues
    Then continue-reviewed-build-after-main-moves: the continuation log records the new destination and a fresh green pass with output "candidate upstream"
    And continue-reviewed-build-after-main-moves: the CLI does not report reconcile_unavailable

  Scenario: The rerun result is visible
    Then continue-reviewed-build-after-main-moves: the CLI reports "candidate upstream" for the rebased tree and exits 0
