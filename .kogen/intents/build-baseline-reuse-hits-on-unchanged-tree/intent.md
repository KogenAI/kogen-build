# Reuse the baseline check on an unchanged tree

Slug: build-baseline-reuse-hits-on-unchanged-tree
Model: not applicable — a deterministic key computation with no state transition
Acceptance:
- .kogen/intents/build-baseline-reuse-hits-on-unchanged-tree/acceptance.feature
- features/steps/build-baseline-reuse-hits-on-unchanged-tree__steps.js
- features/steps/build-baseline-reuse-hits-on-unchanged-tree__driver/reuse_test.go.txt

The baseline of a Build runs every configured check on the unchanged tree (median 6.35 minutes for the full suite). Baseline reuse exists in `build/baseline.go` and `build/reuse_shadow.go` (the reuse key is Verification's `ReuseSnapshot.Key`, and a green receipt in `kogen-reuse-shadow` supplies the baseline result), but the shadow logs `would_reuse: false` for every check, so nothing is reused.

**Cause.** The reuse key hashes the baseline's start tree, and that tree includes the Build's own Intent folder and the acceptance files its Intent lists. Those files differ from Build to Build (each Build brings its own Intent), so two Builds on the same tracked tree and the same checks get different keys. `hostBaseFinder` in `build/hostledger.go` already removes these files for the host ledger, but the receipt probe in `build/reuse_shadow.go` did not.

**Fix.** In `build/reuse_shadow.go` and `build/baseline.go`, key a baseline check's receipt probe (and the receipt the executed check writes) on the start tree without the Build's own Intent paths (`ownIntentPaths`), for every check that does not read them (`readsOwnIntent` false). A check that may read them keeps the key on the whole start tree. When excluding the paths changes nothing, the key is the existing one. The host-ledger key (`b.hostKeys`) stays on the whole start tree. Make each Verification snapshot lazily and once per distinct tree, not once per check. Per-attempt and per-session variables stay out of the key through Verification's existing filter; the Build's own variable set in `build/checkreuse.go` is unchanged. No setting, flag or fallback is added.

Expected outcome: a passed baseline check is reused by the next Build on the same tracked tree even though that Build has another Intent and another per-attempt variable; a changed tracked file makes the check run again.

## Decisions
- The reuse key stays Verification's `ReuseSnapshot.Key`; only the tree it is computed on changes, to the start tree without the Build's own Intent and acceptance paths for checks that cannot read them. The key still changes with the tracked tree, command, tools, lockfiles and non-per-attempt environment. (evidence: build/reuse_shadow.go; build/hostledger.go; build/baseline.go) (source: request)
- The cause named is own-Intent files in the hashed tree: the pinned Verification key already ignores `KL_`, `CODEX_`, `GROK_`, `SSH_` prefixes, `KOGEN_ATTEMPT_ID`, `KOGEN_GENERATION`, `KOGEN_WORKER_STUDIO_TOKEN`, `PWD`, `OLDPWD`, `SHLVL`, `_` and `TERM_SESSION_ID`, and the Build's own list in `build/checkreuse.go` matches it. No other per-attempt variable is demonstrated by the repository, so no new variable names are added. (evidence: build/checkreuse.go; go.mod) (assumption: the real Studio/fleet session sets no further per-attempt variable that must also be ignored; the check_identity of a real run lists HOME, KOGEN_*, LANG, LC_ALL, LOGNAME, NO_COLOR, PATH, SHELL, SSH_AUTH_SOCK, STUDIO_TOKEN_FILE, USER) (source: request)
- A check whose command text or configuration names the Intent folder, the steps folder or a listed acceptance file keeps the whole-tree key, so it never reuses a result obtained with another Intent's files. (evidence: build/hostledger.go) (source: request)
- Reuse stays diagnostic as before: no command or command_result event, no new receipt for a reused check, and a failed receipt is never reused. (evidence: build/baseline.go) (source: request)
- Open limit: a baseline receipt written under the tree without Intent paths does not answer the baseline of a Build whose start tree is the earlier Build's landed tree with that earlier Intent folder inside; that case is answered by the pass receipts of Verification, which are keyed on the landed tree. (evidence: build/reuse_shadow.go) (assumption: the earlier behavior of the second Build of the same Intent on a landed tree reusing the earlier baseline receipt may change; `TestReuseShadowDisagreementIsPrinted` and `TestReuseShadowTakesOneSnapshotPerBaseline` need updating) (source: request)

## Source comparison
- Addressed Acceptance 1: two Builds with different Intents on the same tracked tree and checks, the first passing; the second logs `baseline_reuse_receipt` and does not run the check (scenario 1).
- Addressed Acceptance 2: after a tracked file is committed the third Build runs the check again with a new key (scenario 2; the scenario also requires the unchanged-tree reuse first, so it fails today).
- Addressed Acceptance 3: a different `KOGEN_ATTEMPT_ID`, `KL_` and `SSH_AUTH_SOCK` value in the second Build still reuses (scenario 3).
- Superseded: the per-Build Intent files in the baseline reuse key of `build/reuse_shadow.go`. Nothing else is retired.

## Tests
- A passed baseline check is reused by the next Build on the same tracked tree with another Intent: TestBaselineReuseUnchangedTree/same via the acceptance (regression)
- A tracked file change makes the baseline run the check again: TestBaselineReuseUnchangedTree/changed (regression)
- A different per-attempt variable keeps the reuse: TestBaselineReuseUnchangedTree/variable (regression)
- One Verification snapshot per distinct tree, not per check: update TestReuseShadowTakesOneSnapshotPerBaseline in build/reuse_shadow_test.go to allow the whole-tree and the without-Intent snapshot, still not one per check (existing)
- The disagreement and unchanged-key tests keep their intent: update TestReuseShadowDisagreementIsPrinted so its first Build stops after the baseline (as the receipt fixtures do) so the second Build's key matches the first's receipt (existing)

## Feasibility
- A scratch copy ran `TestBaselineReuseUnchangedTree` with the three subtests: all three fail on the unchanged tree at the marker assertion (`marker = "ran\nran\n", want "ran\n"`), pass with the correct implementation overlay, and the two wrong overlays fail as named. (probe: go test of ./build in a scratch copy, exit 0 for correct, exit 1 for each wrong)
