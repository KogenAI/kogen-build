Feature: Wait for a candidate check before editing its inputs
  This feature covers the prompt regression from native Studio Build 3ba59142:
  a full Mix test was still live when the builder edited tracked test/loop_live_test.exs
  in the same checkout. The candidate input digest changed and three browser scenarios
  refused the stale package. The refusal was correct; the Build guidance must prevent
  the overlapping edit, not make the stale result acceptable.

  Scenario: The shared Build opening tells builders to leave candidate inputs settled
    Given builder-wait-before-editing-test-inputs: the deterministic fixture captures native and external Build openings
    Then builder-wait-before-editing-test-inputs: both Build openings contain this focused-check passage:
      """
      While debugging, run the smallest relevant check and preserve its exit status. If a check you started on the mutable candidate is still running, wait on that same job to finish before editing checked inputs, including tracked tests and implementation files. If you need to edit sooner, stop that check through the available job control and wait until it has stopped before editing. Ordinarily, leave the full suite to configured Verify after edits settle. Then call finish so Kogen's authoritative acceptance, configured checks and independent review run. Do not repeat an unchanged full suite by default; a broad run stays appropriate when the approved change or actual evidence requires it.
      """
