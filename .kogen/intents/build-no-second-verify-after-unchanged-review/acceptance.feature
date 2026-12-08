Feature: No second full verification after a Review that changed nothing
  This feature covers the verification step the Build runs after a Review: it is skipped when the candidate tree is identical to the tree of the last green pass, and runs in full when the tree differs.

  Scenario: A maintainer runs a Build whose Review approves and leaves the candidate tree byte-identical to the tree that last passed verification
    Given build-no-second-verify-after-unchanged-review: a fixture Build with a scripted review
    When build-no-second-verify-after-unchanged-review: I run the local Go case "unchanged"
    Then build-no-second-verify-after-unchanged-review: the Build records exactly one verification pass, none after the review, and commits the reviewed tree

  Scenario: A maintainer runs a Build whose Review repairs a defect and so changes a file in the candidate tree
    Given build-no-second-verify-after-unchanged-review: a fixture Build with a scripted review
    When build-no-second-verify-after-unchanged-review: I run the local Go case "changed"
    Then build-no-second-verify-after-unchanged-review: a second green verification pass finishes before the commit and the commit holds the tree of that pass

  Scenario: A maintainer reads the run log of a Build whose Review changed nothing in the tree
    Given build-no-second-verify-after-unchanged-review: a fixture Build with a scripted review
    When build-no-second-verify-after-unchanged-review: I run the local Go case "unchanged"
    Then build-no-second-verify-after-unchanged-review: the run log has a line saying verification after review was skipped because the tree was unchanged
    When build-no-second-verify-after-unchanged-review: I run the local Go case "changed"
    Then build-no-second-verify-after-unchanged-review: the run log has no line saying verification after review was skipped
