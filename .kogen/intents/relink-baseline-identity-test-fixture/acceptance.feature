Feature: The baseline identity test re-links a valid second executable
  This feature checks the source of TestBaselinePerBaseIdentity: it keeps its equality guard and child invocation, and re-links the second executable with a distinct Go linker build ID at the same path instead of appending bytes.

  Scenario: The identity test source re-links instead of appending bytes
    Given relink-baseline-identity-test-fixture: the repository checkout
    Then relink-baseline-identity-test-fixture: the equality guard, failure text and common child invocation are preserved
    And relink-baseline-identity-test-fixture: the second executable is a Go re-link with a distinct linker build ID moved into the same path with no appended bytes
