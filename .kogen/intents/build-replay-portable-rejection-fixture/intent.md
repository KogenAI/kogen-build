# Make replay rejection fixture portable

Slug: build-replay-portable-rejection-fixture
Model: not applicable — the change edits one test fixture script and has no production state or interacting rules
Acceptance:
- .kogen/intents/build-replay-portable-rejection-fixture/acceptance.feature
- features/steps/build-replay-portable-rejection-fixture__steps.js

In `replay/replay_test.go`, `TestExecuteMissingBuildAndTemporaryDirectory` writes a fake Lab script that counts its calls with `wc -l` and rejects the call whose number equals the selected one (1 or 2). BSD `wc` (macOS) prints a count padded with leading spaces, so the script's text comparison never matches, the fake accepts the call it should reject, and the test fails at `replay_test.go:156` with `<nil>`. After this change the fixture rejects exactly the selected call whether the count is padded or plain, on Linux and on macOS. Only the fixture script inside that test changes. The first and second call cases, the exact call count, the rejected error and the checkout cleanup checks stay as they are.

Nothing is removed or replaced. Production code is not edited (`replay/replay.go` stays byte-identical), no assertion is weakened, no test is skipped, no comment is added, and no fallback or option is added. This is isolated fixture portability under the Order 10 test exemption; no goal loop is adopted and no live experiment is run.

## Decisions
- The only file changed is `replay/replay_test.go`, and within it only the fixture script of `TestExecuteMissingBuildAndTemporaryDirectory`: the count that the script compares with the selected call number is normalized so that a padded count (for example eight characters wide with leading spaces, as BSD `wc` prints) and a plain count both select exactly the same call. (evidence: replay/replay_test.go; replay/replay.go) (source: request)
- The fixture rejects exactly the selected call: the first call for the case 1 and the second call for the case 2, and no other call. Both cases, the exact call-count assertion (`calls` log holds exactly as many `call` lines as the selected number), the `rejected` error assertion and the `git status` cleanup assertion stay unchanged. (evidence: replay/replay_test.go) (source: request)
- `replay/replay.go` and every other production file are not edited; acceptance freezes the SHA-256 of `replay/replay.go` at the approved baseline c3e9147. (evidence: replay/replay.go) (source: request)
- The test still detects an ignored rejection: acceptance runs the unchanged test with a plain count and with a padded count against scratch copies of the replay package whose production code ignores every rejection, ignores only the first or only the second rejection, retries the first or second rejected call, loses the rejection message or leaves a stray file in the checkout, and requires the test to fail each time. (evidence: replay/replay_test.go; replay/replay.go) (source: request)
- Padded counts are proved on Linux by a scratch `wc` that prints the count right-aligned in an eight-character field, put first on the test process's PATH only inside scratch copies; no setting, flag, environment variable or helper is added to the product or the test. (evidence: replay/replay_test.go) (assumption: a right-aligned eight-character count is an accurate stand-in for the macOS BSD wc output) (source: request)
- The full replay package suite (`go test ./replay`, run with `GOFLAGS=-trimpath` as the configured go-test check does) must pass with a plain and with a padded count; the rest of the repository's configured checks apply unchanged. (evidence: .kogen/project.yaml; replay/replay_test.go) (source: request)
- The edited test file has no `Skip` call and no comment. (evidence: replay/replay_test.go) (source: request)

## Source comparison
- Addressed: the fixture rejects exactly the selected call with padded and plain counts, keeping the first and second call cases, the exact call count, the rejected error and cleanup checks (scenarios 1 to 8).
- Addressed: proof on Linux and with a padded count like macOS output, the full replay suite green, and detection of an ignored rejection (scenarios 1 to 8).
- Addressed: no production edits, no skips, no comments, no weakened assertions (scenario 9 and the retained mutations).
- Not changed: the original approved replay inputs and acceptance requirements of the replay Intent goal-loop-replay-20261211; no live experiment, fallback or option.

## Tests
- The fixture rejects exactly the selected call with a padded or a plain count, and the full replay suite is green: the fixture script in `TestExecuteMissingBuildAndTemporaryDirectory`, run by the scenario with both counts (regression)
- An ignored, retried or message-losing rejection and a stray file in the checkout still fail the test: the unchanged assertions of `TestExecuteMissingBuildAndTemporaryDirectory`, shown by the scenario mutations (regression)
- Production stays unchanged and the test file has no skip or comment: scenario 9 (scenario)

## Feasibility
- none
