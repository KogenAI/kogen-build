Feature: The no-mode refusal test pins all five complete CLI forms

  This feature runs the repository's no-mode usage refusal test against a scratch copy of the project in which the usage message has been mutated, and checks the test file and production file bytes.

  Background:
    Given pin-complete-standalone-cli-forms: a scratch copy of the project whose command builds

  Scenario: The existing usage refusal behavior is preserved
    When pin-complete-standalone-cli-forms: I run the no-mode usage refusal test in the scratch copy
    Then pin-complete-standalone-cli-forms: the no-mode usage refusal test passes
    And pin-complete-standalone-cli-forms: the production command file is unchanged from HEAD

  Scenario: The usage test file is the reference test
    Then pin-complete-standalone-cli-forms: the usage test file is the Git blob "c23d6d672be36f97431340be152607ca56e07536"

  Scenario Outline: Removing a supported form fails the no-mode refusal test
    When pin-complete-standalone-cli-forms: I remove the "<mode>" form from the usage forms of the scratch copy
    And pin-complete-standalone-cli-forms: I run the no-mode usage refusal test in the scratch copy
    Then pin-complete-standalone-cli-forms: the no-mode usage refusal test fails

    Examples:
      | mode                 |
      | build                |
      | resume               |
      | prepare-continuation |
      | reconstruct          |
      | reconstruction       |

  Scenario Outline: Moving an option to another mode fails the no-mode refusal test
    When pin-complete-standalone-cli-forms: I move the "<option>" option from the "<from>" form to the "<to>" form in the usage forms of the scratch copy
    And pin-complete-standalone-cli-forms: I run the no-mode usage refusal test in the scratch copy
    Then pin-complete-standalone-cli-forms: the no-mode usage refusal test fails

    Examples:
      | option                             | from                 | to             |
      | --slug <slug>                      | build                | resume         |
      | --id <build-id>                    | resume               | build          |
      | --binding <file>                   | prepare-continuation | reconstruct    |
      | --evidence <file>                  | reconstruct          | reconstruction |
      | --archive <absolute-new-directory> | reconstruct          | reconstruction |
      | --item <queue-item-id>             | reconstruction       | reconstruct    |
