Feature: build-prompt-keeps-unrequested-behaviour: the builder keeps behaviour the Intent does not mention

  This feature reads the builder's instructions and the first request of a scripted Build, as a maintainer would.
  A local Go fixture composes the real builder request against a scripted provider; no real model is called.

  Scenario: The instructions carry the rule once
    Given build-prompt-keeps-unrequested-behaviour: the builder instructions are dumped
    Then build-prompt-keeps-unrequested-behaviour: exactly one bullet keeps the existing behaviour, diagnostics and error paths the Intent does not name as changing
    And build-prompt-keeps-unrequested-behaviour: that bullet sits immediately before the bullet starting "- When the implementation is complete, call finish."
    And build-prompt-keeps-unrequested-behaviour: that bullet tells the builder to compare each rewritten path with the base version before finishing

  Scenario: The opening request of a Build contains the rule
    Given build-prompt-keeps-unrequested-behaviour: the scripted Go fixture is available
    When build-prompt-keeps-unrequested-behaviour: I run a scripted Build against a fixture project whose base code prints a diagnostic on a missing input
    Then build-prompt-keeps-unrequested-behaviour: the first builder request contains the bullet that keeps the diagnostics and error paths the Intent does not name as changing

  Scenario: The prompt golden is regenerated
    Given build-prompt-keeps-unrequested-behaviour: the scripted Go fixture is available
    When build-prompt-keeps-unrequested-behaviour: I run the existing test "TestPromptsAreByteEqualToTheElixirFunctions"
    Then build-prompt-keeps-unrequested-behaviour: the test passed with its builder case run
    And build-prompt-keeps-unrequested-behaviour: the golden records the byte count and sha256 of the new builder prompt and not those of the old one

  Scenario: Deleting named obsolete code still works
    Given build-prompt-keeps-unrequested-behaviour: the scripted Go fixture is available
    When build-prompt-keeps-unrequested-behaviour: I run a scripted Build whose Intent retires the named legacy-export behaviour
    Then build-prompt-keeps-unrequested-behaviour: the instructions keep unnamed behaviour and still tell the builder to delete the obsolete code, tests and docs the Intent names in the same change
    And build-prompt-keeps-unrequested-behaviour: the final commit removes the legacy-export behaviour and keeps the diagnostic line
