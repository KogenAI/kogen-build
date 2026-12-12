Feature: The replay rejection fixture selects exactly one call with a padded or a plain count
  This feature checks that the fake Lab of the replay test rejects exactly the selected call
  whether wc prints a plain count or a count padded with leading spaces, and that the test
  still detects an ignored rejection.

  Background:
    Given build-replay-portable-rejection-fixture: the replay package and its test file exist

  Scenario: The selected fixture test passes with a plain and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    And build-replay-portable-rejection-fixture: the whole replay suite passes with a plain count and with a padded count

  Scenario: Ignoring every rejected call is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "every Lab rejection is ignored"

  Scenario: Ignoring the first rejected call is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "the first Lab rejection is ignored"

  Scenario: Ignoring the second rejected call is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "the second Lab rejection is ignored"

  Scenario: Retrying the first rejected call is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "the first rejected call is retried"

  Scenario: Retrying the second rejected call is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "the second rejected call is retried"

  Scenario: A rejection that loses its message is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "the rejection message is dropped"

  Scenario: A stray file in the checkout is detected
    Then build-replay-portable-rejection-fixture: the selected fixture test passes with a plain count and with a padded count
    Then build-replay-portable-rejection-fixture: the selected fixture test fails with a plain count and with a padded count when "a stray file is left in the checkout"

  Scenario: replay.go is left as approved
    Then build-replay-portable-rejection-fixture: replay.go is byte-identical to the approved version
    And build-replay-portable-rejection-fixture: the replay test file has no skip and no comment
