Feature: The no-mode refusal test pins every supported mode

  This feature runs the repository's no-mode usage refusal test against a scratch copy of the project in which one supported form has been removed from the usage message.

  Background:
    Given cli-no-mode-complete-forms: a scratch copy of the project whose command builds

  Scenario: The unmodified usage message passes the no-mode refusal test
    When cli-no-mode-complete-forms: I run the no-mode usage refusal test in the scratch copy
    Then cli-no-mode-complete-forms: the no-mode usage refusal test passes

  Scenario Outline: Removing a supported form fails the no-mode refusal test
    When cli-no-mode-complete-forms: I remove the "<mode>" form from the usage forms of the scratch copy
    And cli-no-mode-complete-forms: I run the no-mode usage refusal test in the scratch copy
    Then cli-no-mode-complete-forms: the no-mode usage refusal test fails

    Examples:
      | mode                 |
      | build                |
      | resume               |
      | prepare-continuation |
      | reconstruct          |
      | reconstruction       |
