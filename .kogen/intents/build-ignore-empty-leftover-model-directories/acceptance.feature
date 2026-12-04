Feature: Discover maintained models in a reused checkout
  This feature exercises native Build and Resume in the existing local Git fixture with scripted provider responses.

  Scenario: A clean checkout can follow an archived prior candidate
    The simulated prior Studio candidate writes untracked model files. Simulated recovery moves the files out of the checkout, leaving .kogen/models/studio-retire-browser-product-ui genuinely empty and Git clean. The different Intent reaches numbered Verify and reports the deliberately red ordinary gate, retaining its candidate, the empty directory and the prior checkpoint.
    Then build-ignore-empty-leftover-model-directories: the native test selection "TestLeftoverSequentialBuild" passes

  Scenario: Keep verifying complete unrelated models and refuse invalid input
    The current Intent itself has no model. An unrelated complete pair is verified with its recorded invariant and bounds and remains untouched. A source with no manifest, a malformed manifest, and a manifest whose named source is missing each refuse with the input path and retain the candidate.
    Then build-ignore-empty-leftover-model-directories: the native test selection "TestLeftoverNonemptyModels" passes

  Scenario: Resume the exact saved candidate without bypassing Verify or Review
    A native builder_verify checkpoint is retained after finish and before the first whole-Intent Verify. Resume refuses changed approval bytes and a changed candidate. Restoring the exact candidate and approval permits the ordinary route through the original acceptance and independent Review. The same-Intent empty-directory promotion regression remains passing.
    Then build-ignore-empty-leftover-model-directories: the native test selection "TestLeftoverResumeBuilderVerify,TestPromoteEmptyDirectoryUsesApprovedModel" passes
