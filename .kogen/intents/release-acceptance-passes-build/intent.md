# Restore release acceptance for Build

Slug: release-acceptance-passes-build
Model: not applicable — this fixes a reported Build outcome, without introducing state.
Acceptance:
- .kogen/intents/release-acceptance-passes-build/acceptance.feature
- features/steps/release-acceptance-passes-build__steps.js
- features/steps/release-acceptance-passes-build__driver/witness_test.go.txt

With kogen-build main, the Kogen release acceptance passes: the is-even fixture builds and reviews, and the release can adopt it. The release run on 11 Dec 2026 00:27Z with only kogen-build swapped failed 1 of 271 scenarios (270 passed), at `Then the exit code is 1`, reporting `AssertionError: building is-even` and `controller/internal_error: the staged index changed`. The source log is EU2 (ssh -J kogen-bench-eu-lanes kogen-bench-eu2, user lanes), `/home/lanes/work.noindex/kogen-release/runs/20261211T002717Z/only-kogen-build.checks.log` line 66 and full `only-kogen-build.log`. Do not weaken checks or review.

## Decisions
- Preserve independently advanced destination continuation. (decision: D2, round 1) (evidence: build/movedbase_resume_test.go; build/route.go) (revises: D1 because The request does not prescribe a particular refusal for a caller commit.) (source: request)
- The complete Kogen release acceptance and is-even fixture build and review require human evaluation in the release environment; this repository does not contain the external release suite or fixture. (decision: D3, round 1) (evidence: README.md) (source: request)

## Source comparison
- addressed: the request's release acceptance failure and is-even Build/review objective are covered by the outcome above and the active-Build regression in acceptance.feature; the complete external release acceptance needs the release-environment evaluation in Decisions.
- omitted: none. The remote release log was unreachable from this shaping environment. The local fixture in acceptance exercises the command boundary and Git change without requiring an external checkout.
- conflicting: none identified.

## Tests
- The reported release failure: reproduce the failure at the standalone Build command boundary (regression)
- The release's is-even fixture builds and reviews: run the existing Kogen release acceptance against the assembled release with this kogen-build (existing)

## Feasibility
- none
