# Add a make check entry point

Slug: build-make-check-entry
Model: not applicable — a Makefile target and one README sentence; the change has no state or interacting rules
Acceptance:
- .kogen/intents/build-make-check-entry/acceptance.feature
- features/steps/build-make-check-entry__steps.js

The repository has no single command that runs its checks: `.kogen/project.yaml` lists them as separate entries. Add a `Makefile` at the repository root with a `check` target, declared `.PHONY`, whose recipe runs exactly these four commands in this order and stops at the first failure (make runs no later command and itself exits non-zero, make's own status rather than the failing command's code):

1. `test -z "$(gofmt -l .)"`
2. `go build ./...`
3. `go vet ./...`
4. `GOFLAGS=-trimpath go test ./...`

In the Makefile the shell's `$(...)` must be written `$$(...)` so that make passes it to the shell instead of expanding it itself; `make -n check` must print the command as `test -z "$(gofmt -l .)"`. No recipe line ignores a failure.

README.md mentions `make check` as the one command to run before a change is finished.

Nothing else changes: `.kogen/project.yaml` stays byte-for-byte as it is, no check is added, no command is changed and no test is touched.

## Decisions
- The Makefile has only the `check` target, declared `.PHONY`, with the four commands as recipe lines in the stated order and no failure-ignoring prefix or setting, so make's default stop-at-first-failure applies. (evidence: .kogen/project.yaml) (source: request)
- Stop-at-first-failure is observed in a scratch copy with fake `gofmt` and `go` programs first on PATH that log each call; the exact non-zero status of make is not asserted. (assumption: acceptance observes the stop with fake tools rather than the real Go toolchain, because the real suite takes minutes) (source: request)
- README.md gets a sentence naming `make check` as the one command to run before a change is finished; where in the README it goes is the Build's choice. (evidence: README.md) (source: request)
- `.kogen/project.yaml` is not edited; acceptance compares its SHA-256 with the value at the base commit. (evidence: .kogen/project.yaml) (source: request)

## Source comparison
- Four commands in the stated order, stop at first failure, `.PHONY`: addressed by the Makefile `check` target; acceptance scenarios "`make check` runs the listed checks in order" and "It stops at the first failure".
- README names `make check` before finishing a change: addressed by README.md; scenario "The README names it".
- `.kogen/project.yaml` unchanged, no checks added, no tests touched: scenario "Nothing else changes".

## Tests
- `make -n check` prints the four commands in order, also when a file named `check` exists: a scenario running make through the real CLI (scenario)
- make stops at the first failing command, whichever of the four fails: a scenario running `make check` in a scratch copy with fake tools (scenario)
- README tells the reader to run `make check` before finishing a change: a scenario reading README.md (scenario)
- `.kogen/project.yaml` unchanged and no Go test file touched: a scenario comparing the file hash and the working tree status (scenario)

## Feasibility
- none
