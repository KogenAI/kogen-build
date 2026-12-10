Feature: Identify the limit behind a Build refusal
  Scenario: kogen-build refuses a request because it reached a configured limit. Outcome: the refusal names the specific limit and its configured value; refusals that omit either are rejected. Reject an implementation that gives only a generic refusal without identifying the limiting value.
    Given refusals-name-their-limit: the Build fixture is compiled
    When refusals-name-their-limit: the fixture reaches its limits
    Then refusals-name-their-limit: each refusal identifies the reached limit and its value
      | kind  | value |
      | stall | 3     |
      | round | 2     |
