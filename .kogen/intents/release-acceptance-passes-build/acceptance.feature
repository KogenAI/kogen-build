Feature: Release acceptance passes with kogen-build
  Scenario: The caller moves HEAD during a Build
    Given release-acceptance-passes-build: an approved Build fixture and a scripted builder
    When release-acceptance-passes-build: the caller commits a separate change while the builder is finishing
    Then release-acceptance-passes-build: the Build exits 1 without the staged index internal error
