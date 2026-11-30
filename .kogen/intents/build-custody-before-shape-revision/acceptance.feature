Feature: Expose native Build custody before Shape revises
  This feature exercises the read-only custody entry point of package build directly, through
  the package's own Go fixtures on disposable Git repositories with a scripted provider (no
  paid provider call). It uses real native Build, Resume and Recover runs to create the records.

  Scenario: A stopped Build in the same checkout owns its Intent
    Given build-custody-before-shape-revision: the native fixture harness is available
    Then build-custody-before-shape-revision: the read returns the stopped Build's native run ID and a supported next action

  Scenario: An unreadable or changed relevant record never clears
    Given build-custody-before-shape-revision: the native fixture harness is available
    Then build-custody-before-shape-revision: a damaged, absent, moved, re-slugged, re-rooted or label-only terminal record returns an owner or an error and never a clear

  Scenario: Unrelated, other-checkout and proved completed or recovered lineages clear
    Given build-custody-before-shape-revision: the native fixture harness is available
    Then build-custody-before-shape-revision: an unrelated slug, a different checkout, a completed lineage and a recovered lineage each return a successful clear

  Scenario: A completed descendant releases only its own lineage
    Given build-custody-before-shape-revision: the native fixture harness is available
    Then build-custody-before-shape-revision: a separate unresolved Build keeps its own ID after another lineage completes and a moved terminal record is not evidence

  Scenario: The read changes nothing, contacts no provider and takes no second lock
    Given build-custody-before-shape-revision: the native fixture harness is available
    Then build-custody-before-shape-revision: every record is byte-identical after the read, no provider request is made and it returns while the caller holds the Build lock
