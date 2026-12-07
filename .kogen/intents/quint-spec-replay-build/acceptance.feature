Feature: Replay maintained specs through final Build verification
  This feature drives real Builds of a local enrolled fixture, with real Quint and a shell native driver, and observes commits, refusals and Resume.

  Scenario: Replayed code, spec and driver land in one commit
    Given quint-spec-replay-build: the Build tests and the replay fixtures compile
    When quint-spec-replay-build: I run the Go case "TestReplayLand"
    Then quint-spec-replay-build: the enrolled fixture lands one commit holding the replayed code, spec and driver bytes with both paths replayed, history untouched and the independent and active checks run

  Scenario: An omitted path or divergent replay is refused
    Given quint-spec-replay-build: the Build tests and the replay fixtures compile
    When quint-spec-replay-build: I run the Go case "TestReplayRefused"
    Then quint-spec-replay-build: the omitted path, the divergent replay and the red maintained model are each refused by name and leave HEAD unchanged

  Scenario: Interrupted and repaired passes verify the final tree
    Given quint-spec-replay-build: the Build tests and the replay fixtures compile
    When quint-spec-replay-build: I run the Go case "TestReplayRepair"
    Then quint-spec-replay-build: the resumed Build shows the same reviewer the replay mismatch of its repair and only the repaired tree lands

  Scenario: Commit retry needs intact replay evidence
    Given quint-spec-replay-build: the Build tests and the replay fixtures compile
    When quint-spec-replay-build: I run the Go case "TestReplayRetry"
    Then quint-spec-replay-build: an intact retry commits the saved tree once while missing or changed replay evidence leaves HEAD unchanged

  Scenario: History edits are refused and model-free stays model-free
    Given quint-spec-replay-build: the Build tests and the replay fixtures compile
    When quint-spec-replay-build: I run the Go case "TestReplayHistory"
    Then quint-spec-replay-build: the history edit is refused with approved bytes unchanged and the model-free fixture lands without a model directory
