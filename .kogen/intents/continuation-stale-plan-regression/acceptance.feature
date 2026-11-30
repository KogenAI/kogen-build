Feature: A stale continuation plan is refused without side effects
  This feature checks a model-free regression test that is added to build/continuation_test.go.
  A prepared continuation plan becomes stale when a tracked candidate file changes. Executing it
  with a fresh binding and an admission callback must refuse before the callback runs, before a new run
  is created and before any provider request. Nothing in continuation authorization, locking or resume changes.

  Scenario: No file other than the scoped test file changes and its existing tests stay
    Given continuation-stale-plan-regression: the project checkout has the continuation test file
    When continuation-stale-plan-regression: I list the paths changed from HEAD outside this Intent's own files
    Then continuation-stale-plan-regression: no path other than build/continuation_test.go is changed
    And continuation-stale-plan-regression: the three upstream tests of build/continuation_test.go are all still there

  Scenario: The added regression test passes against the current production code
    Given continuation-stale-plan-regression: the project checkout has the continuation test file
    When continuation-stale-plan-regression: I run the tests added to build/continuation_test.go
    Then continuation-stale-plan-regression: at least one test was added and every added test passed

  Scenario: The added test notices an admission callback that runs on a stale plan
    Given continuation-stale-plan-regression: the project checkout has the continuation test file
    When continuation-stale-plan-regression: I run the added tests against production that calls the admission callback before checking the prepared evidence
    Then continuation-stale-plan-regression: at least one added test failed on its own assertions

  Scenario: The added test notices a stale plan that is no longer refused
    Given continuation-stale-plan-regression: the project checkout has the continuation test file
    When continuation-stale-plan-regression: I run the added tests against production that no longer refuses a stale plan
    Then continuation-stale-plan-regression: at least one added test failed on its own assertions
