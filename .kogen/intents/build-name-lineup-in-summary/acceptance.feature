Feature: Name the configured lineup in the landed Build summary

  Scenario: A native Build names its builder and reviewer
    When build-name-lineup-in-summary: I land the "Native" Build fixture
    Then build-name-lineup-in-summary: the landing summary retains these completion lines:
      """
      ^  checks: acceptance 2/2, model not applicable$
      ^  review: approved$
      ^  repairs: 0 · tokens: 4 · time: [0-9hms]+$
      """
    Then build-name-lineup-in-summary: the landing header is immediately followed by these lineup lines:
      """
        build model: chatgpt/gpt-6.1-terra (high)
        review model: chatgpt/gpt-6.1-sol (low)
      """

  Scenario: An external reviewer is named without private configuration
    When build-name-lineup-in-summary: I land the "External" Build fixture
    Then build-name-lineup-in-summary: the terminal output omits the fixture credential and private endpoint values
    Then build-name-lineup-in-summary: the landing summary retains these completion lines:
      """
      ^  checks: acceptance 2/2, model not applicable$
      ^  review: approved$
      ^  review repaired: app[.]txt$
      ^  repairs: 1 · tokens: 2 · time: [0-9hms]+$
      ^  review executor: claude-code [(]harness-reported tokens input=unknown cached=unknown output=unknown reasoning=unknown, estimate unknown[)]$
      """
    Then build-name-lineup-in-summary: the landing header is immediately followed by these lineup lines:
      """
        build model: openai-compatible/local-builder (medium)
        review model: external claude-code/claude-opus-5-5 (xhigh)
      """
