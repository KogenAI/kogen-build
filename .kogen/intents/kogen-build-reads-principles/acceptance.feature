Feature: kogen-build-reads-principles: Build hands the knowledge file for its phase to the model

  This feature runs a real native Build against a scripted provider in a fixture repository, as a maintainer would.
  A local Go fixture writes the untracked knowledge files and records what the provider receives; no real model is called.

  Scenario: Knowledge reaches the model under a heading
    Given kogen-build-reads-principles: the focused Go fixture is available
    When kogen-build-reads-principles: Build runs against the scripted provider in a repository whose build.md knowledge file exists
    Then kogen-build-reads-principles: the provider input holds the full text of build.md under a heading naming it the knowledge for the Build phase
    And kogen-build-reads-principles: the provider input holds the Intent
    When kogen-build-reads-principles: Build runs against the scripted provider in a repository without a build.md knowledge file
    Then kogen-build-reads-principles: the provider input has no heading naming knowledge for the Build phase
    And kogen-build-reads-principles: Build completed and committed

  Scenario: Only the Build file is read
    Given kogen-build-reads-principles: the focused Go fixture is available
    When kogen-build-reads-principles: Build runs against the scripted provider in a repository where shape.md and review.md knowledge files sit beside build.md
    Then kogen-build-reads-principles: the provider input holds the text of build.md
    And kogen-build-reads-principles: the provider input holds none of the text of shape.md or review.md
