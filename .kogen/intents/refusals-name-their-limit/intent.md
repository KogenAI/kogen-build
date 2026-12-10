# Name the limits behind Build refusals

Slug: refusals-name-their-limit
Model: not applicable — this changes refusal diagnostics, not the Build state machine
Acceptance:
- .kogen/intents/refusals-name-their-limit/acceptance.feature
- features/steps/refusals-name-their-limit__steps.js
- features/steps/refusals-name-their-limit__observer.js
- features/steps/refusals-name-their-limit__driver/main.go

Every refusal in kogen-build caused by a limit identifies that limit and states its value. When a request is refused because it reached a configured limit, the refusal must name the specific limit and its configured value. Refusals omitting either, including generic refusals without the limiting value, are rejected. This applies across kogen-build, not only to the representative paths in the scenario. Preserve the existing triggering conditions, stop classifications, and outcomes; do not introduce new limits or configuration.

## Decisions
- Every refusal in kogen-build caused by a limit identifies that limit and states its value. (decision: D1, round 1) (evidence: build/noprogress.go; build/context.go) (source: request)
- The external identical-red-pass stop must identify its actual stopping limit rather than presenting the number of rounds consumed as though it were the executor's configured round cap; retain the existing stop classification and useful failure details. (decision: D2, round 1) (evidence: build/noprogress.go; build/builder.go; build/k19_no_progress_test.go) (source: request)

## Source comparison
- Addressed: the request's every-limit guarantee and specific configured value are in Decisions and the outcome above; the exact requested scenario name and the rejected generic, unnamed and valueless results are covered by acceptance.feature and its observer controls. The scenario exercises a real Build both at its executor round cap and at the distinct identical-red-pass stop, where the executor's cap is higher.
- Addressed: sibling requests for kogen-loop, kogen-shaping and kogen-verification are outside this repository's scope; this contract is for kogen-build. Existing refusal categories and stop behavior are preserved, not replaced.

## Tests
- Every limit-caused refusal identifies the actual limit and its value: update relevant Build limit-refusal tests and add regression coverage for any uncovered limit paths (regression)
- The external identical-red-pass and executor-round stops report their respective reached limits and values: execute the Build fixture and check refusal output (scenario)
- Existing stop classifications and successful behavior stay unchanged: retain existing relevant Build tests (existing)

## Feasibility
- evidence: {"id":"refusal-observer","kind":"observer","inputs":["features/steps/refusals-name-their-limit__observer.js"],"observers":["features/steps/refusals-name-their-limit__observer.js"],"checks":[{"name":"good","command":"node features/steps/refusals-name-their-limit__observer.js good","exit":0,"output":"observer accepted\n"},{"name":"bad","command":"node features/steps/refusals-name-their-limit__observer.js bad","exit":1,"output":"observer rejected\n"}]}
