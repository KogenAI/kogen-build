Feature: Reuse the baseline check on an unchanged tree
  This feature observes two or three real Builds in a disposable Git repository, each with its own Intent files, and whether the baseline reuses a passed check.

  Scenario: A maintainer runs two Builds one after the other on the same tree with the same checks, the first passing
    Given build-baseline-reuse-hits-on-unchanged-tree: temporary Git fixtures
    When build-baseline-reuse-hits-on-unchanged-tree: I run the local Go case "same"
    Then build-baseline-reuse-hits-on-unchanged-tree: the second Build logs baseline_reuse_receipt citing the first Build's receipt, the marker still holds one line and no receipt is added

  Scenario: A maintainer runs the second Build after one tracked file changed
    Given build-baseline-reuse-hits-on-unchanged-tree: temporary Git fixtures
    When build-baseline-reuse-hits-on-unchanged-tree: I run the local Go case "changed"
    Then build-baseline-reuse-hits-on-unchanged-tree: the third Build runs the check again, the marker holds two lines and reuse_shadow reports would_reuse false on a new key

  Scenario: A maintainer runs the second Build with a different per-attempt variable
    Given build-baseline-reuse-hits-on-unchanged-tree: temporary Git fixtures
    When build-baseline-reuse-hits-on-unchanged-tree: I run the local Go case "variable"
    Then build-baseline-reuse-hits-on-unchanged-tree: the second Build still logs baseline_reuse_receipt and the marker still holds one line
