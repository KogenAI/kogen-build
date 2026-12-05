Feature: Select applicable native final checks
  This feature observes one KogenAI/kogen-build final verification pass, not the preliminary baseline measurement. All checks append their names to a fresh log outside the candidate.

  Scenario: An isolated change runs only its mapped checks
    Given build-select-applicable-checks: the approved fixture has a policy and changes "cli/entry.go"
    Then build-select-applicable-checks: final verification executes "cli,always" and skips "backend" for "no changed path matches its policy prefixes" with unmapped paths ""

  Scenario: An unmapped path runs every check
    Given build-select-applicable-checks: the approved fixture has a policy and changes "cli/entry.go,cli-extra/flag.go"
    Then build-select-applicable-checks: final verification executes "cli,backend,always" and skips "" for "" with unmapped paths "cli-extra/flag.go"

  Scenario: No policy runs every check
    Given build-select-applicable-checks: the approved fixture has no policy and changes "cli/entry.go"
    Then build-select-applicable-checks: final verification executes "cli,backend,always" and skips "" for "" with unmapped paths ""
