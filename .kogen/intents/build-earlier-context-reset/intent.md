# Trim the builder's context at half the old limit

Slug: build-earlier-context-reset
Model: not applicable — the change is a size threshold on one conversation window plus the content of its reset message, with no state machine of its own
Acceptance:
- .kogen/intents/build-earlier-context-reset/acceptance.feature
- features/steps/build-earlier-context-reset__steps.js
- features/steps/build-earlier-context-reset__driver/fixture_test.go.txt

The native builder's conversation is today trimmed (the local working-window reset in `prepareContext`, `build/context.go`) only when a request would exceed the whole input ceiling (524288 bytes), so each of its many model turns can carry about 80k tokens. This Intent makes the native builder's conversation trim when a request exceeds half of that ceiling, so later requests are smaller.

Boundaries:
- Only the native builder's (`build`) conversation trims at half the ceiling. The review conversations and the external executor keep their behavior.
- The full ceiling stays the hard bound of every request sent.
- When the builder's window is trimmed, the request that follows still carries the Intent and the acceptance feature (the mandatory opening messages the existing reset already keeps), the latest verification feedback and the files the builder wrote. The reset message of the builder's window carries the latest verification feedback and the paths the candidate changed since the start; no wording or field name of that carrying is fixed.
- No turn limit is added. The native builder has none today (`MaxRounds: 0` in `build/executor_native.go`; only the external executor's round cap in `build/builder.go` exists) and none is introduced by this change. Nothing else is replaced or removed.
- Existing tests whose expectations depend on the builder's window first being trimmed at the full ceiling are updated to the half ceiling; their other expectations are unchanged.

## Decisions
- The trigger is a fixed constant: the builder's complete request is trimmed when its measured size exceeds half of the input ceiling that `agent.Measure` reports for the builder's role (524288 today, so 262144). It is not a setting, flag or environment variable. (evidence: build/context.go; build/builder.go) (source: request)
- Only the native builder's conversation (owner `build`) uses the half ceiling; the review owner keeps the full-ceiling trigger. (evidence: build/context.go) (assumption: the user means the builder only, as the request says) (source: request)
- The trim reuses the existing local working-window reset, which keeps the mandatory opening messages (Intent, acceptance feature) and the newest exchange. The reset message of the builder additionally states the latest verification feedback (when a verification pass exists) and the paths changed by the candidate since the Build's start. (evidence: build/context.go; build/executor_native.go) (source: request)
- A trim triggered below the full ceiling that cannot produce a smaller request is skipped and the untrimmed request, which still fits the full ceiling, is sent; the existing `context_budget_exceeded` refusal remains only for a request that does not fit the full ceiling even after a trim. (decision: D4, round 1) (evidence: build/context.go) (assumption: sending the untrimmed request is preferred to failing a Build that is still within the old ceiling) (source: request)
- No turn limit is added: the native executor's `MaxRounds` stays 0 and no new counter stops a Build. (decision: D5, round 1) (evidence: build/executor_native.go; build/builder.go) (source: request)
- Trim the native builder's conversation when its complete request exceeds half of the input ceiling reported for its role (262144 of 524288 today), as a fixed constant. (decision: D1, round 1) (constraint: not a setting, flag or environment variable) (constraint: owner build only) (evidence: build/context.go; build/builder.go) (assumption: Probe in a scratch copy showed the fixture trims at first request over 262144 with the correct overlay; review owner left unchanged by assumption.) (source: request)
- Reuse the local working-window reset; the builder's reset message additionally carries the latest verification feedback and the changed paths since start. (decision: D2, round 1) (evidence: build/context.go; build/executor_native.go) (assumption: Field names are not pinned by acceptance.) (source: request)
- No turn limit added; native MaxRounds stays 0. (decision: D3, round 1) (evidence: build/executor_native.go; build/builder.go) (assumption: A scratch run of 250 turns passed with the correct overlay and failed with a 207-turn wrong overlay.) (source: request)

## Source comparison
- Addressed: trim the native builder's accumulated context at half of today's threshold (scenario "A maintainer runs a native Build whose context grows past half of the old threshold"; the fixture asserts the trim happens when a request first passes 262144 bytes and the request after it is smaller).
- Addressed: keep the Intent, the acceptance feature, the latest verification feedback and the files the builder wrote (scenario "A maintainer inspects the request sent right after a trim"; the fixture runs a red verification pass, then a long round, and inspects the first request after the trim).
- Addressed: add no turn limit (scenario "A maintainer runs a long native Build"; 250 builder turns complete with exit 0 and the trims still happen at the half ceiling).
- Omitted by design: the review conversations' threshold and the external executor, which the request does not name.

## Tests
- The builder's window is trimmed when a request first passes half the ceiling and the following request is smaller: `TestEarlierResetTrimsAtHalfTheOldThreshold` in the Go fixture (integration)
- The request after a trim still carries the Intent, the acceptance feature, the latest verification feedback and a file the builder wrote: `TestRequestAfterTheTrimKeepsIntentFeedbackAndWrittenFiles` (integration)
- A native Build of 250 turns is not stopped and trims at the half ceiling: `TestALongBuildIsNotStoppedByATurnLimit` (integration)
- Tests of the old full-ceiling trigger of the builder (for example `TestAConversationOverTheBudgetIsResetToALocalWorkingWindow` in build/context_test.go) keep passing with updated expectations where they depended on the old threshold: the existing tests (existing)

## Feasibility
- none
