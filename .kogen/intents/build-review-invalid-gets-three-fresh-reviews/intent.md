# Allow three fresh reviews after invalid ones

Slug: build-review-invalid-gets-three-fresh-reviews
Model: not applicable — the change is one counting rule of an existing retry decision, exercised through the real Build and its run log
Acceptance:
- .kogen/intents/build-review-invalid-gets-three-fresh-reviews/acceptance.feature
- features/steps/build-review-invalid-gets-three-fresh-reviews__steps.js
- features/steps/build-review-invalid-gets-three-fresh-reviews__driver/run.cjs
- features/steps/build-review-invalid-gets-three-fresh-reviews__driver/fixture_test.go.txt

When an independent review of a green candidate ends without a valid verdict, Build starts up to three automatic fresh reviews of the same unchanged green tree (reviews 2, 3 and 4 after an invalid review 1, 2 and 3), instead of the single one it starts today (`reviewWithRetry` in `build/review_retry.go`). A fourth invalid review of that tree stops the Build as before: `candidate/review_invalid`, the review-only checkpoint saved, run event `review_only` with `eligible` true and `next` "stop", and the retry record `review_retry.invalid` holding four entries. Everything else is unchanged: each fresh review is a new conversation of the same kind; the reviewer's uncommitted edits are discarded and logged (`review_edits_discarded`) before every automatic fresh review; a valid `changes` verdict is not an invalid review and takes the existing route for a changes verdict with no further automatic review; an invalid review is never an approval and never invents a finding. Scope is kogen-build only; no setting, flag or environment variable is added.

Build changes `build/review_retry.go` so that the automatic fresh review is allowed while fewer than three invalid reviews of this green tree are already recorded, and updates the doc comments and every existing test in `build/` that asserts exactly one automatic retry (for example `TestKReviewRetry2AnyEnd`, the "a second failure stops with a review-only checkpoint" case of `TestKReviewRetry2DiscardEdits`, the "a second spending ends only its own allowance" cases of `TestKReviewRetrySeparateAllowances`, and the `k_reviewretry*` tests that script a second invalid review) to the three-retry rule, keeping their other assertions.

## Decisions
- Up to 3 automatic fresh reviews: a green tree gets at most four reviews without a resume; the fourth invalid review stops with the review-only checkpoint saved (decision: D1, round 1) (evidence: build/review_retry.go; build/core_state.go) (source: request)
- The allowance is counted per verified tree, as the one automatic review is today: the number of invalid reviews recorded for the same green tree in the retry record decides whether another automatic fresh review follows (decision: D2, round 1) (evidence: build/review_retry.go; build/core_state.go) (source: request)
- An invalid review is never an approval and never invents a defect: an exhausted allowance stops with `candidate/review_invalid`, and no approve is logged without a valid review record (decision: D3, round 1) (evidence: build/review_retry.go) (source: request)
- A valid changes verdict from a fresh review is not an invalid review: it is handled exactly as for any changes verdict, with no extra automatic review (decision: D4, round 1) (evidence: build/review_retry.go; build/k_reviewretry_valid_test.go) (source: request)

## Source comparison
- Up to 3 automatic fresh reviews, with `review_retry` kind automatic for reviews 2 and 3 and no resume: addressed by scenario 1.
- Bounded allowance, review-only checkpoint kept, `review_only` eligible true next stop, `reviewRetry.Invalid` with 4 entries: addressed by scenario 2.
- Valid `changes` verdict after an invalid review follows the existing changes route with no extra review: scenario 3 observes today's behavior for a changes verdict, which the existing `k_reviewretry_valid_test.go` records as the `candidate/review_blocked` stop of the real reviewer.
- Reviewer's uncommitted edits discarded before each fresh review: scenario 4.
- An invalid review never becomes an approval: scenario 5, and the invariant is also checked inside every other scenario.
- Mac Studio logs and issue 35845063 are evidence only and are not reproduced.

## Tests
- Up to three automatic fresh reviews, landing without resume: scenario 1 of the acceptance feature, real Build with a scripted provider (scenario)
- Bounded allowance and saved review-only checkpoint with four invalid entries: scenario 2 (scenario)
- A valid changes verdict after an invalid review is not retried: scenario 3 (scenario)
- Reviewer edits discarded and logged before each fresh review: scenario 4 (scenario)
- No approval without a valid review record: scenario 5 (scenario)
- Existing one-retry assertions of the k_reviewretry tests: update to the three-retry rule (existing)

## Feasibility
- none
