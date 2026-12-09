Feature: build-prompt-says-how-to-edit: the builder prompt says how to edit and what not to run

  This feature reads the builder's instructions in build/prompts/builder.md as a maintainer would.

  Scenario: A maintainer reads the editing rules of the builder prompt
    Given build-prompt-says-how-to-edit: the builder prompt is read
    Then build-prompt-says-how-to-edit: a rule says to change existing files with "write_file" and not with "sed", "perl", "tee" or "here-documents"

  Scenario: A maintainer reads the testing rules of the builder prompt
    Given build-prompt-says-how-to-edit: the builder prompt is read
    Then build-prompt-says-how-to-edit: a rule says never to run the complete test suite or the whole gate and to run only focused tests

  Scenario: A maintainer reads the git rules of the builder prompt
    Given build-prompt-says-how-to-edit: the builder prompt is read
    Then build-prompt-says-how-to-edit: a rule says not to commit, push, stash, reset or switch branches
    And build-prompt-says-how-to-edit: every other original rule is still there
