Feature: Explain the native Build disposition after Review
  This feature reproduces the reported Studio run 130eb8f5 condition using a local scripted provider, not a reconstruction of its private artifacts.

  Scenario: A valid changes verdict hands off with zero repairs
    When build-terminal-repair-disposition: Build receives a valid blocking verdict without edits by Review
    Then build-terminal-repair-disposition: the stop explains the unchanged repair count and identifies the exact Review receipt and checkpoint

  Scenario: A failed check is repaired automatically by Review
    When build-terminal-repair-disposition: a Review edit fails the tidy check and the same reviewer fixes it
    Then build-terminal-repair-disposition: the trace records automatic repair of the exact failed check before landing

  Scenario: Exhausted repair names the terminal failed check
    When build-terminal-repair-disposition: Review repeatedly hits the same final tidy failure
    Then build-terminal-repair-disposition: the stop records the repair limit and the final failed check instead of a submitted changes verdict

  Scenario: A rejected submission is not a terminal stop
    When build-terminal-repair-disposition: Review submits approve with a blocking finding and then submits a valid approval
    Then build-terminal-repair-disposition: the rejection remains separate from approval and does not become an automatic repair or a stop

  Scenario: No valid verdict supplies no Review receipt
    When build-terminal-repair-disposition: both review conversations end without a valid verdict
    Then build-terminal-repair-disposition: the stop records the review-only checkpoint but leaves the receipt unknown
