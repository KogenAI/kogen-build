Feature: Protect the per-machine model lineup during a Build
  This feature runs real Builds against a temporary Git repository with the existing fake provider
  and a valid per-machine lineup file, and observes what the Build refuses or lands.

  Background:
    Given build-protect-local-model-lineup: the Build fixture with a valid per-machine lineup is available

  Scenario: A Build that edits the per-machine lineup is refused
    When build-protect-local-model-lineup: I run the Build fixture with this input:
      """
      {"Mode":"local-edit-in-build"}
      """
    Then build-protect-local-model-lineup: the Build is refused with baseline_changed naming ".kogen/local/models.yaml" and lands nothing

  Scenario: A resumed Build whose per-machine lineup changed after the checkpoint is refused
    When build-protect-local-model-lineup: I run the Build fixture with this input:
      """
      {"Mode":"local-edit-then-resume"}
      """
    Then build-protect-local-model-lineup: the Build is refused with baseline_changed naming ".kogen/local/models.yaml" and lands nothing

  Scenario: An unchanged per-machine lineup lets the Build land
    When build-protect-local-model-lineup: I run the Build fixture with this input:
      """
      {"Mode":"unchanged"}
      """
    Then build-protect-local-model-lineup: the Build lands one commit that contains the candidate

  Scenario: The team lineup keeps its protected-file behavior
    When build-protect-local-model-lineup: I run the Build fixture with this input:
      """
      {"Mode":"team-edit-in-build"}
      """
    Then build-protect-local-model-lineup: the team lineup file still has its committed bytes
