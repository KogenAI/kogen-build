Feature: Replay the five failed Studio test builds on the goal loop
  This feature checks that the replay command runs the five failed Studio test builds,
  reports files converted of files asked with green or stuck and the reason, and records
  the Lab run goal-loop-replay-20261211.

  Background:
    Given goal-loop-replay-20261211: a Studio checkout whose replay Intents each name the test files to convert
    And goal-loop-replay-20261211: a kogen-build stand-in that converts some of the named files and ends green or stuck

  Scenario: Each of the five runs reports files converted of files asked, green or stuck, and the reason
    When goal-loop-replay-20261211: the replay command is run with workspace "studio" and product "kogen-build"
    Then goal-loop-replay-20261211: the replay command exits 0
    And goal-loop-replay-20261211: the replay reports these runs in order
      | case     | slug                    | files_asked | files_converted | outcome | reason                                               |
      | 3a-run-1 | studio-tests-sandbox-3a | 3           | 3               | green   | all 2 checks passed                                  |
      | 3a-run-2 | studio-tests-sandbox-3a | 3           | 1               | stuck   | stuck: no edits in the last turn                     |
      | 3a-eu    | studio-tests-sandbox-3a | 3           | 0               | stuck   | stuck: the model asked a question instead of editing |
      | 3b       | studio-tests-sandbox-3b | 2           | 2               | green   | all 2 checks passed                                  |
      | 4a       | studio-tests-sandbox-4a | 4           | 2               | stuck   | stuck: acceptance still unmet after the last turn    |

  Scenario: The replay records the complete Lab run goal-loop-replay-20261211
    When goal-loop-replay-20261211: the replay command is run with workspace "studio" and product "kogen-build"
    Then goal-loop-replay-20261211: the replay command exits 0
    And goal-loop-replay-20261211: the replay payload is identified as "goal-loop-replay-20261211" for model "gpt-6.1-terra/medium" on kogen-loop "578c35cf" and kogen-build "bfba2e3a"
    And goal-loop-replay-20261211: the Studio CLI was called three times, to add the report document, to add the Lab run and to read the Lab run back
    And goal-loop-replay-20261211: the report document holds exactly the replay output as its body
    And goal-loop-replay-20261211: the Lab run is recorded as "goal-loop-replay-20261211" with the report document as its result

  Scenario: The replay starts each build on its own copy with the goal-loop model and no limits
    When goal-loop-replay-20261211: the replay command is run with workspace "studio" and product "kogen-build"
    Then goal-loop-replay-20261211: the replay command exits 0
    And goal-loop-replay-20261211: kogen-build was started five times with only build, the project and the slug
    And goal-loop-replay-20261211: each build saw the model "gpt-6.1-terra/medium" for the build role and the unchanged project configuration
    And goal-loop-replay-20261211: the original Studio checkout is unchanged
    And goal-loop-replay-20261211: the EU case alone was started through the EU executable

  Scenario: A build result that is not JSON is reported as stuck and the other runs are still recorded
    Given goal-loop-replay-20261211: the kogen-build stand-in prints no JSON for the slug "studio-tests-sandbox-3b"
    When goal-loop-replay-20261211: the replay command is run with workspace "studio" and product "kogen-build"
    Then goal-loop-replay-20261211: the replay command exits 0
    And goal-loop-replay-20261211: the replay reports these runs in order
      | case     | slug                    | files_asked | files_converted | outcome | reason                                               |
      | 3a-run-1 | studio-tests-sandbox-3a | 3           | 3               | green   | all 2 checks passed                                  |
      | 3a-run-2 | studio-tests-sandbox-3a | 3           | 1               | stuck   | stuck: no edits in the last turn                     |
      | 3a-eu    | studio-tests-sandbox-3a | 3           | 0               | stuck   | stuck: the model asked a question instead of editing |
      | 3b       | studio-tests-sandbox-3b | 2           | 0               | stuck   | no build result: not json                            |
      | 4a       | studio-tests-sandbox-4a | 4           | 2               | stuck   | stuck: acceptance still unmet after the last turn    |
    And goal-loop-replay-20261211: the Studio CLI was called three times, to add the report document, to add the Lab run and to read the Lab run back

  Scenario: A Lab run that reads back as not_found fails the replay
    Given goal-loop-replay-20261211: the Studio CLI stand-in reports the Lab run as not_found when it is read back
    When goal-loop-replay-20261211: the replay command is run with workspace "studio" and product "kogen-build"
    Then goal-loop-replay-20261211: the replay command exits with a failure
    And goal-loop-replay-20261211: the replay failure names not_found
