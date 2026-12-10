Feature: make check reports every failing check in one run
  This feature runs the repository's real make check entry point in a scratch copy that holds the
  Makefile and the scripts directory, with fake gofmt and go programs first on PATH, and observes the
  exit status, the summary block and the failed output.

  Scenario: All pass
    When kogen-build-check-all-failures: I run "make check" in a scratch copy of the Makefile and scripts with fake tools failing: "none"
    Then kogen-build-check-all-failures: the run exited zero
    And kogen-build-check-all-failures: the summary block lists exactly:
      | status | command                           |
      | PASS   | test -z "$(gofmt -l .)"           |
      | PASS   | go build ./...                    |
      | PASS   | go vet ./...                      |
      | PASS   | GOFLAGS=-trimpath go test ./...   |
    And kogen-build-check-all-failures: the fake tools were called exactly as:
      | call          |
      | gofmt -l .    |
      | go build ./...|
      | go vet ./...  |
      | go test ./... |
    And kogen-build-check-all-failures: the Makefile check recipe calls a script in the scripts directory that exists

  Scenario: Two failures shown together
    When kogen-build-check-all-failures: I run "make check" in a scratch copy of the Makefile and scripts with fake tools failing: "build,test"
    Then kogen-build-check-all-failures: the run exited non-zero
    And kogen-build-check-all-failures: the summary block lists exactly:
      | status | command                           |
      | PASS   | test -z "$(gofmt -l .)"           |
      | FAIL   | go build ./...                    |
      | PASS   | go vet ./...                      |
      | FAIL   | GOFLAGS=-trimpath go test ./...   |
    And kogen-build-check-all-failures: the output of each failed command is printed above the summary under its FAIL line:
      | command                           | output line                  |
      | go build ./...                    | fake go build: stdout line   |
      | go build ./...                    | fake go build: stderr line   |
      | GOFLAGS=-trimpath go test ./...   | fake go test: stdout line    |
      | GOFLAGS=-trimpath go test ./...   | fake go test: stderr line    |

  Scenario: Later commands still run
    When kogen-build-check-all-failures: I run "make check" in a scratch copy of the Makefile and scripts with fake tools failing: "gofmt"
    Then kogen-build-check-all-failures: the run exited non-zero
    And kogen-build-check-all-failures: the summary block lists exactly:
      | status | command                           |
      | FAIL   | test -z "$(gofmt -l .)"           |
      | PASS   | go build ./...                    |
      | PASS   | go vet ./...                      |
      | PASS   | GOFLAGS=-trimpath go test ./...   |
    And kogen-build-check-all-failures: the fake tools were called exactly as:
      | call          |
      | gofmt -l .    |
      | go build ./...|
      | go vet ./...  |
      | go test ./... |
    And kogen-build-check-all-failures: the output of each failed command is printed above the summary under its FAIL line:
      | command                   | output line                             |
      | test -z "$(gofmt -l .)"   | fake gofmt: broken.go needs formatting  |
