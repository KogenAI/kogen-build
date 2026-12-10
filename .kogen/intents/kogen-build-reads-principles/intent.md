# Read the Build knowledge file

Slug: kogen-build-reads-principles
Model: not applicable — the change is a pure function of one optional file's presence and text, with no state or interacting rules
Acceptance:
- .kogen/intents/kogen-build-reads-principles/acceptance.feature
- features/steps/kogen-build-reads-principles__steps.js
- features/steps/kogen-build-reads-principles__driver/fixture_test.go.txt

The Factory lane writes one untracked file per phase into the target repository before each attempt. For Build the file is `.kogen/local/knowledge/build.md`. When it exists, Build hands its full text to the Build model together with the Intent, under a heading that names it as the knowledge for the Build phase. When it does not exist, the instructions carry no such heading and Build runs as it does today. Build reads no other file from `.kogen/local/knowledge/`: `.kogen/local/knowledge/shape.md` and `.kogen/local/knowledge/review.md` are never read. Nothing tracked is added to any repository, and no setting, flag or environment variable is added.

The builder's opening brief (`Attempt.brief` in `build/builder.go`) is the one place where the Intent reaches the builder, for the native model and for an external executor alike; the knowledge section belongs in its stable part, directly after the Intent block and before the acceptance feature. Everything else in the brief stays as it is, so a repository without the file receives the brief byte for byte as today.

## Decisions
- Build reads exactly one file, `.kogen/local/knowledge/build.md`, from the checkout root, by that fixed path; no other file of `.kogen/local/knowledge/` is listed, read or searched for, and no directory scan is done, so `.kogen/local/knowledge/shape.md` and `.kogen/local/knowledge/review.md` beside it are never read. (decision: D1, round 1) (constraint: .kogen/local/knowledge/shape.md and .kogen/local/knowledge/review.md in the same directory are never read) (evidence: build/builder.go; build/util.go) (source: request)
- When the file exists its full text, verbatim and untruncated, is part of the brief's stable text directly after the Intent block, under a Markdown heading line that names it the knowledge for the Build phase; the chosen heading is `# Knowledge for the Build phase (.kogen/local/knowledge/build.md)`. Acceptance accepts any Markdown heading line containing "knowledge" and "Build phase", so the exact wording is free. (decision: D2, round 1) (evidence: build/builder.go) (assumption: the exact heading wording and its place after the Intent block are left to the builder; the request only requires a heading naming it the knowledge for the Build phase) (source: request)
- When the file does not exist, the brief has no knowledge section and no heading naming knowledge, and Build runs and completes exactly as before; no placeholder text is added. (decision: D3, round 1) (constraint: the brief of a repository without build.md is unchanged) (evidence: build/builder.go) (source: request)
- The section is added in `brief()`, which both the native opening message and an external executor's first prompt use, so the model of either executor receives it; no new executor option or setting is added. (decision: D4, round 1) (evidence: build/builder.go) (source: request)
- Acceptance runs a real native Build against the existing scripted fake provider (`newEnv`, `fakeProvider`) through a Go fixture test compiled into the build package with `go test -c -overlay`, as the existing opening-brief and builder-prompt Intents do, because `kogen-build` has no mode that dumps the provider input. (decision: D5, round 1) (evidence: build/helper_test.go; features/steps/build-opening-brief-lists-only-named-directories__driver/fixture_test.go.txt; features/steps/build-prompt-keeps-unrequested-behaviour__steps.js) (source: request)
- The existing context goldens (`build/testdata/context-golden.json`, `build/testdata/context-external-golden.json`) record briefs of repositories without the knowledge file and stay unchanged. (decision: D6, round 1) (constraint: no golden file changes) (evidence: build/builder.go) (assumption: those goldens' fixtures have no `.kogen/local/knowledge/build.md`; the Build confirms by running the build package tests) (source: request)

## Source comparison
- Addressed: Build 1 (the file's full text reaches the Build model with the Intent under a heading naming it the knowledge for the Build phase) by scenario "Knowledge reaches the model under a heading".
- Addressed: Build 2 (without the file no such heading and Build runs) by the second half of scenario "Knowledge reaches the model under a heading", which checks the heading is absent, the exit status is 0 and a commit was made.
- Addressed: Build 3 (no other file of `.kogen/local/knowledge/` is read) by scenario "Only the Build file is read", with `.kogen/local/knowledge/shape.md` and `.kogen/local/knowledge/review.md` beside `.kogen/local/knowledge/build.md`.
- Omitted by design: how the Factory lane writes the file and what its content is (Studio principles, canon rules, recipes, dependency usage rules, check results); Build treats the file as opaque text.
- Kept unchanged: the rest of the brief, the builder instructions, the review and every other phase.

## Tests
- A present `build.md` reaches the provider input in full with the Intent under a knowledge heading, and an absent one adds no such heading while Build completes: scenario "Knowledge reaches the model under a heading" (scenario)
- Only `build.md` is read, not `.kogen/local/knowledge/shape.md` or `.kogen/local/knowledge/review.md`: scenario "Only the Build file is read" (scenario)
- The brief carries the section when the file exists and no heading when it does not: a focused test in the build package beside the existing brief tests, using `newEnv` and the fake provider (integration)
- Briefs of repositories without the file are unchanged: the existing context and brief goldens and tests keep passing (existing)

## Feasibility
- none
