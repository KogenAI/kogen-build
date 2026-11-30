Feature: Continue a stopped Build with an authorized corrected candidate
  This feature exercises the native corrected-candidate continuation of a Build that stopped as
  no_progress, on disposable Git repositories with scripted providers (no paid provider call).
  Preparation records the saved candidate tree and the proposed corrected tree; execution runs
  the full original acceptance and configured checks and a fresh independent review on the
  corrected tree and commits only the tree that passed both.

  Scenario: A corrected candidate lands after fresh verification and independent review
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: exactly the prepared corrected tree is committed once, after fresh setup, full checks and a fresh independent review, with the original run unchanged and nothing else committed

  Scenario: Changed custody refuses before any effect
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: a continuation with changed approval, checkpoint, start commit, protected baseline, index or unrelated files is refused before any effect

  Scenario: Old green evidence cannot authorize landing
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: a corrected candidate that fails an original scenario or configured check is never committed and a review repair is verified again before commit

  Scenario: Protected contracts remain protected
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: a correction that edits the approved Intent or protected acceptance is refused

  Scenario: The continuation is bound to the prepared correction and lands once
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: a substituted or changed corrected tree is refused and a repeated completed continuation makes no further commit

  Scenario: Other stop reasons stay refused and existing Resume behavior is retained
    Given resume-with-authorized-corrected-candidate: the native fixture harness is available
    Then resume-with-authorized-corrected-candidate: other stop reasons are refused and the existing Resume behavior is retained
