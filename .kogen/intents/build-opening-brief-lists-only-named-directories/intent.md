# Shrink the Build opening brief

Slug: build-opening-brief-lists-only-named-directories
Model: not applicable — the change is a pure function of the repository's path list, the Intent text and the README presence, with no state
Acceptance:
- .kogen/intents/build-opening-brief-lists-only-named-directories/acceptance.feature
- features/steps/build-opening-brief-lists-only-named-directories__steps.js
- features/steps/build-opening-brief-lists-only-named-directories__driver/fixture_test.go.txt

The builder's opening brief (`Attempt.brief` in `build/builder.go`, which both the native opening message and the external executor's first prompt use; the index in `build/file_index.go`) is about 95 KB: the README is 18 KB and the file index takes up to 64 KB. This Intent makes it smaller in two ways, and everything else in the brief stays unchanged.

Rules:
- The README is no longer put in the brief as text. When `README.md` exists in the repository root, the brief names `README.md` as a path to read with the existing read tool and does not contain the README's text. When there is no README the brief keeps its existing "(no README.md)" text.
- The file index shows the files under the directories the Intent names, plus the files it names, and no file outside them: when the Intent names the directory `build`, the opening brief lists files under `build` and no file outside it. The index says that the other paths still exist and can be read and searched, with the existing notice (it contains `omitted paths still exist`).
- A path is named by the Intent when a whitespace-separated token of the Intent's text, stripped of surrounding backticks, quotes, parentheses and trailing `,` `.` `;` `:`, equals a repository path (that file is named), or equals a directory that contains repository paths, with or without a trailing slash (every repository path below that directory is named). The lines of the Intent's `Acceptance:` list are not part of the text that names paths, so a file is not listed merely because it is an acceptance or protected path. The repository paths are the output of `git ls-files --cached --others --exclude-standard`.
- The index keeps its existing form for what it shows: `# Files`, the `total paths`, `listed paths` and `omitted paths` lines (counts are those of the whole repository, listed plus omitted equal total), the notice, a `## Listed paths` section with one path per line, and the `## Omitted directories` summary. Open limit: the existing fixed 65536-byte bound still applies to the index; if the named paths alone exceed it, the existing deterministic bounded selection applies among them. The result depends only on the path set and the Intent text.
- The verbatim whole listing and the breadth selection of unnamed paths in `fileIndexBound` are removed, and the same scoping applies wherever the index is rebuilt to fit the provider budget (`Attempt.fitInventory`, which no longer adds the protected baseline or acceptance paths as listed paths). The protected paths stay in the brief's `# Protected paths` section. No setting, flag or environment variable is added.
- Existing tests and goldens that record the old brief (README text, the full listing of a small repository such as `README.md` in the index) are updated to the new brief, including `build/testdata/context-golden.json` and `build/testdata/context-external-golden.json`; this is a deliberate change of what the brief records.

## Decisions
- "The directories the Intent names" and "the files it names" mean the tokens of the Intent's text as described in the rules above; the Intent's text is the only source of names. (evidence: build/builder.go; build/file_index.go) (assumption: the user accepts matching whole tokens of the Intent text against repository paths as what it means for the Intent to name a path) (source: request)
- The README pointer is the path `README.md` with an instruction to read it with the existing read tool; the exact wording is free. With no README the existing "(no README.md)" text stays. (evidence: build/builder.go) (source: request)
- The index always takes the scoped form (no verbatim whole-listing form for small repositories), because the request lists only named paths whatever the repository's size; the 65536-byte bound stays the one fixed constant. (evidence: build/file_index.go) (source: request)
- The opening brief lists files under `build` and no file outside it, when the Intent names the directory `build`: the index lists only the named files and the files under named directories, with no extra listing of protected baseline or acceptance paths and with the Acceptance: list lines not counting as naming. (evidence: build/file_index.go; build/builder.go) (revises: D2 because the request's outcome allows no file outside the named directory in the index, while the current code passes the protected baseline and Acceptance paths as required paths at build/builder.go line 97 that fileIndexBound always lists) (source: request)
- The Intent's text is the only source of names: whole whitespace-separated tokens, stripped of surrounding backticks/quotes/parentheses and trailing punctuation, matched against repository paths; a matching directory names everything below it. (decision: D1, round 1) (constraint: Repository paths are git ls-files --cached --others --exclude-standard output) (evidence: build/builder.go; build/file_index.go) (assumption: The user must confirm that token matching on the Intent text is what 'the Intent names' means.) (source: request)
- README is replaced by a pointer to README.md; with no README the existing '(no README.md)' text stays. (decision: D3, round 1) (evidence: build/builder.go) (source: request)
- The index always takes the scoped compact form with the fixed 65536-byte bound; breadth selection of unnamed paths is removed. (decision: D4, round 1) (evidence: build/file_index.go) (source: request)
- The opening brief lists files under `build` and no file outside it, when the Intent names the directory `build`: the index lists only the named files and the files under named directories, with no extra listing of protected baseline or acceptance paths and with the Acceptance: list lines not counting as naming. (decision: D5, round 1) (constraint: The 65536-byte bound stays as a separate open limit) (evidence: build/file_index.go; build/builder.go) (revises: D2 because the request's outcome allows no file outside the named directory in the index, while the current code passes the protected baseline and Acceptance paths as required paths at build/builder.go line 97 that fileIndexBound always lists) (source: request)

## Source comparison
- Addressed: file index only for the named directories and files, no file outside them, with the other paths said to exist and be readable and searchable (scenarios 1 and 3).
- Addressed: README as a pointer to its path, not its text (scenario 2).
- Unchanged by design: the rest of the brief (Intent, acceptance feature, model, testing rules, commands, protected paths section), the 65536-byte index bound, the typed context-budget failure.
- Retired: the breadth selection of unnamed paths, the verbatim whole listing and the always-listed required paths in the index; `README.md` is no longer in the index of a repository that does not name it.

## Tests
- Intent naming the directory `build` lists the files under `build` and no file outside it, with truthful counts and the still-exist notice: `TestOpeningBriefListsOnlyTheNamedDirectory` in the acceptance driver (scenario)
- README present: the brief names README.md and does not contain its text, the rest of the stable brief stays: `TestOpeningBriefPointsAtTheReadme` (scenario)
- Intent naming an existing file lists that file and no other unnamed file: `TestOpeningBriefListsTheNamedFile` (scenario)
- Existing brief, index and golden tests are updated to the new brief (`build/file_index_test.go`, `build/executor_native_test.go`, `build/build_test.go`, `build/inventory_fit_test.go`, `build/testdata/context-golden.json`, `build/testdata/context-external-golden.json`): the existing tests of the unchanged parts (determinism, bound, display of odd paths) keep passing (existing)

## Feasibility
- none
