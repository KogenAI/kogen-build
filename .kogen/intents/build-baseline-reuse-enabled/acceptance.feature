Feature: Reuse a matching green Build baseline receipt
  This feature skips only the redundant pre-edit execution, not the final verification and review gates.

  Scenario: Green receipt reused
    Given build-baseline-reuse-enabled: temporary Git and Go check fixtures
    When build-baseline-reuse-enabled: I run the local Go case "green"
    Then build-baseline-reuse-enabled: two Builds using echo ran >> marker leave one line; the second logs baseline_reuse_receipt with the check name, matching reuse_sha256, first log path and saved_wall_ms, no command event, no failure in baseline_checks and no new receipt

  Scenario: Use a receipt from whole-Intent Verify
    Given build-baseline-reuse-enabled: temporary Git and Go check fixtures
    When build-baseline-reuse-enabled: I run the local Go case "pass"
    Then build-baseline-reuse-enabled: the next Build on the landed tree skips the baseline command and cites the verification receipt without writing another receipt

  Scenario: Changed inputs rerun
    Given build-baseline-reuse-enabled: temporary Git and Go check fixtures
    When build-baseline-reuse-enabled: I change each baseline input independently
      | tree     |
      | command  |
      | tool     |
      | lockfile |
      | PATH     |
    Then build-baseline-reuse-enabled: with an earlier green receipt the changed input runs the check once, emits command and reuse_shadow with would_reuse false, and emits no baseline_reuse_receipt

  Scenario: A failed receipt is never reused
    Given build-baseline-reuse-enabled: temporary Git and Go check fixtures
    When build-baseline-reuse-enabled: I run the local Go case "failed"
    Then build-baseline-reuse-enabled: with only a matching status-1 receipt the check runs and command_result records its actual status 1, without baseline_reuse_receipt

  Scenario: Switch and unavailable shadow
    This scenario contrasts the two fallbacks with default green-receipt reuse using the same command in independent fixtures.
    Given build-baseline-reuse-enabled: temporary Git and Go check fixtures
    When build-baseline-reuse-enabled: I run the local Go case "off"
    Then build-baseline-reuse-enabled: with KOGEN_BASELINE_REUSE=off and a matching green receipt the check runs and reuse_shadow reports would_reuse true, without baseline_reuse_receipt
    When build-baseline-reuse-enabled: I run the local Go case "corrupt"
    Then build-baseline-reuse-enabled: when kogen-reuse-shadow holds a matching green line followed by corrupt data the check runs with one reuse_shadow_unavailable event with a non-empty reason and no baseline_reuse_receipt
    When build-baseline-reuse-enabled: I run the local Go case "green"
    Then build-baseline-reuse-enabled: two Builds using echo ran >> marker leave one line; the second logs baseline_reuse_receipt with the check name, matching reuse_sha256, first log path and saved_wall_ms, no command event, no failure in baseline_checks and no new receipt
