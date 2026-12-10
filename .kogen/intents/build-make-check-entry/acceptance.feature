Feature: One make check entry point
  This feature adds a Makefile with a check target that runs the repository's four checks in order
  and stops at the first failure, and names it in the README.

  Scenario: `make check` runs the listed checks in order
    When build-make-check-entry: I run "make -n check" in the repository root
    Then build-make-check-entry: the run exited 0 and printed exactly these lines:
      """
      test -z "$(gofmt -l .)"
      go build ./...
      go vet ./...
      GOFLAGS=-trimpath go test ./...
      """
    When build-make-check-entry: I run "make -n check" in a scratch copy of the Makefile that also holds a file named "check"
    Then build-make-check-entry: the run exited 0 and printed exactly these lines:
      """
      test -z "$(gofmt -l .)"
      go build ./...
      go vet ./...
      GOFLAGS=-trimpath go test ./...
      """

  Scenario: It stops at the first failure
    When build-make-check-entry: I run "make check" in a scratch copy of the Makefile with fake tools, once with each of gofmt, build, vet and test failing
    Then build-make-check-entry: every run exited non-zero and the fake tools were called exactly as:
      | failing | calls                                                           |
      | gofmt   | gofmt -l .                                                      |
      | build   | gofmt -l . && go build ./...                                    |
      | vet     | gofmt -l . && go build ./... && go vet ./...                    |
      | test    | gofmt -l . && go build ./... && go vet ./... && go test ./...   |

  Scenario: The README names it
    Then build-make-check-entry: README.md has a paragraph telling the reader to run "make check" before finishing a change

  Scenario: Nothing else changes
    Then build-make-check-entry: .kogen/project.yaml has SHA-256 "bae79f6d5330556f5634558c998d48e69740917a895a0c0c74cfede86a0195d6"
    And build-make-check-entry: no Go test file is added or modified in the working tree
