# Report every failing check in one run

Slug: kogen-build-check-all-failures
Model: not applicable — a Makefile recipe and a small sequential shell script; the change has no state or interacting rules
Acceptance:
- .kogen/intents/kogen-build-check-all-failures/acceptance.feature
- features/steps/kogen-build-check-all-failures__steps.js

`make check` currently runs four commands in one recipe, so it stops at the first failing command and hides every later failure. Change it so that one run shows every problem.

`make check` runs the same four commands as today, in the same order (`test -z "$(gofmt -l .)"`, `go build ./...`, `go vet ./...`, `GOFLAGS=-trimpath go test ./...`), and keeps going after a command fails. After the last command it prints one summary block: a line `check summary:` followed by one line per command, `PASS <command>` or `FAIL <command>`, in command order. The full output (stdout and stderr) of each failed command is printed above the summary, under a line `== FAIL <command>`. `make check` exits non-zero when any command failed and zero when all passed.

The runner is a script under `scripts/` that the Makefile calls; it takes the commands to run as its arguments, so the Makefile still holds the command list. The Makefile keeps `check` declared `.PHONY`. No dependency is added. The old recipe, one line per command that stops at the first failure, is replaced by the single runner call; no fallback to it remains. `.kogen/project.yaml` is not edited.

## Decisions
- The runner is a POSIX sh script under scripts/ that takes each command as one argument, runs it through sh -c in order, never stops at a failure, prints the full output of each failed command under a line '== FAIL <command>', then prints 'check summary:' and one 'PASS <command>' or 'FAIL <command>' line per command, and exits 1 if any failed, else 0. (decision: D1, round 1) (constraint: No new dependency) (constraint: The Makefile check recipe passes exactly the four existing commands in the existing order) (evidence: Makefile; .kogen/project.yaml) (source: request)
- Acceptance observes the real `make check` entry point in a scratch copy holding only the Makefile and scripts/, with fake gofmt and go programs first on PATH, because the real suite takes minutes. A tool failing stands for a command replaced by a failing command; the script file name is not asserted, only that the Makefile calls an existing file under scripts/. (evidence: features/steps/build-make-check-entry__steps.js) (assumption: the caller confirms fake tools are an acceptable stand-in for replaced failing commands) (source: request)
- Output of passing commands is not printed; only failed commands get their full output (stdout and stderr) above the summary. (assumption: the caller confirms passing command output may be omitted) (source: request)
- The earlier Intent build-make-check-entry stated that make check stops at the first failure and that its recipe lines are the four commands; this request replaces that behaviour. Its historical files are left untouched. (decision: D4, round 1) (evidence: .kogen/intents/build-make-check-entry/intent.md) (source: request)
- Acceptance observes the real `make check` entry point in a scratch copy holding only the Makefile and scripts/, with fake gofmt and go programs first on PATH, because the real suite takes minutes. A tool failing stands for a command replaced by a failing command; the script file name is not asserted, only that the Makefile calls an existing file under scripts/. (decision: D2, round 1) (evidence: features/steps/build-make-check-entry__steps.js) (assumption: The caller confirms fake tools are an acceptable stand-in for replaced failing commands.) (source: request)
- Output of passing commands is not printed; only failed commands get their full output (stdout and stderr) above the summary. (decision: D3, round 1) (assumption: The caller confirms passing command output may be omitted.) (source: request)

## Source comparison
- Runs every command it runs today, same order, keeps going after a failure: addressed by the runner and the Makefile; scenarios "All pass" and "Later commands still run".
- Summary block `check summary:` with `PASS`/`FAIL` lines, failed output under `== FAIL <command>` above it: addressed by the runner; scenario "Two failures shown together".
- Exit non-zero when any failed, zero when all passed: scenarios "All pass" and "Two failures shown together".
- Runner script under scripts/ called from the Makefile, no new dependency: scenario "All pass" checks the Makefile calls an existing script under scripts/.
- Stop-at-first-failure of build-make-check-entry: superseded by this request; its historical files are not edited.
- `.kogen/project.yaml` checks pass unchanged: existing configured checks.

## Tests
- All four commands run and every one is listed PASS, exit zero, Makefile calls a script under scripts/: a scenario running `make check` with fake tools (scenario)
- Two failing commands are both listed FAIL with their output above the summary and the run exits non-zero: a scenario running `make check` with fake tools (scenario)
- A failing first command does not stop the later commands, each still gets a PASS or FAIL line: a scenario running `make check` with fake tools (scenario)
- The repository's own checks stay green: go-test, vet, compile and format checks of .kogen/project.yaml (existing)

## Feasibility
- none
