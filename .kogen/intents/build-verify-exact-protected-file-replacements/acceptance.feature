Feature: Consume an exact protected transition through native Build
  This feature uses temporary approved Git projects. The sidecar proposes the whole project.yaml including its final newline. The new configuration drops README.md from protect, changes the command of policy, and adds result. The builder marks app.txt as candidate. A fixer can perturb that materialization before Verify; no second approval is available.

  Scenario: Sign only the materialization checked and independently approved
    When build-verify-exact-protected-file-replacements: Build runs the "exact" fixture
    Then build-verify-exact-protected-file-replacements: policy and result run on the approved bytes with result status 0
    And build-verify-exact-protected-file-replacements: Review sees the protected diff and resulting checks and approves the committed exact tree

  Scenario: A newly configured failure outweighs the old green command
    When build-verify-exact-protected-file-replacements: Build runs the "red" fixture
    Then build-verify-exact-protected-file-replacements: policy and result run on the approved bytes with result status 19
    And build-verify-exact-protected-file-replacements: Build stops without review or commit

  Scenario: Green checks do not substitute for independent approval
    When build-verify-exact-protected-file-replacements: Build runs the "no verdict" fixture
    Then build-verify-exact-protected-file-replacements: policy and result run on the approved bytes with result status 0
    And build-verify-exact-protected-file-replacements: Review sees the protected diff and resulting checks but supplies no verdict and nothing lands

  Scenario Outline: Reject materialization drift even after the protect rule disappears
    When build-verify-exact-protected-file-replacements: Build runs the "<fault>" fixture
    Then build-verify-exact-protected-file-replacements: the fixer encountered the exact replacement before the fault
    And build-verify-exact-protected-file-replacements: Build stops without review or commit
    Examples:
      | fault       |
      | omitted     |
      | substituted |
      | other guard |
      | mode        |
      | alias       |

  Scenario Outline: Neither stale authority nor request text permits a replacement
    When build-verify-exact-protected-file-replacements: Build runs the "<authority>" fixture
    Then build-verify-exact-protected-file-replacements: the resulting command did not run
    And build-verify-exact-protected-file-replacements: Build stops without review or commit
    Examples:
      | authority     |
      | stale base    |
      | stale original|
      | stale receipt |
      | sidecar       |
      | unmarked      |
      | request alone |
