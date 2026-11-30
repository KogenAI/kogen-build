Feature: Emit the Shape revision command after Build recovery
  This feature runs the native recovery of a real blocked Build through the build package's own
  Go fixtures on a disposable Git repository with a scripted provider (no paid provider call),
  and observes what Recover prints and leaves behind.

  Scenario: Recovery prints the complete shape revision command
    Given recover-advises-shape-revision: the native recovery fixture harness is available
    Then recover-advises-shape-revision: the output has one line that is exactly the shape revision command with the original full contract hash and the shell-quoted correction file and checkout

  Scenario: Recovery no longer prints the standalone refine command
    Given recover-advises-shape-revision: the native recovery fixture harness is available
    Then recover-advises-shape-revision: the output has no standalone refine command

  Scenario: The remaining guidance follows the shape revision command
    Given recover-advises-shape-revision: the native recovery fixture harness is available
    Then recover-advises-shape-revision: the guidance after the Preserved line is the shape revision command, the fresh approval commands and the build command with the context file, in that order

  Scenario: Archive, cleanup and refusal behavior are kept
    Given recover-advises-shape-revision: the native recovery fixture harness is available
    Then recover-advises-shape-revision: the archive, receipt, restored checkout, index and ignored files are as before and a second recovery is refused without advising a revision
