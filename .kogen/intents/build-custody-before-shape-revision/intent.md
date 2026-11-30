# Expose native Build custody before Shape revises

Slug: build-custody-before-shape-revision
Model: not applicable — the read is a stateless decision over persisted Build records; it owns no state and has no interacting transitions
Acceptance:
- .kogen/intents/build-custody-before-shape-revision/acceptance.feature
- features/steps/build-custody-before-shape-revision__steps.js
- features/steps/build-custody-before-shape-revision__driver/run.cjs
- features/steps/build-custody-before-shape-revision__driver/fixture_test.go.txt

This Intent adds one shared, exported, read-only entry point to package `build` of kogen-build that the two Shaping callers use, while they hold the ordinary exclusive project Build lock, to learn whether an Intent has outstanding native Build custody before Shape revises it. The read never changes the checkout, runs Build or contacts a provider. It adds no CLI, no runtime output marker, no custom JSON, no workflow change and no test-only adapter. Nothing existing is removed or replaced. The Shaping consumer, the held Shaping Build 02fcd759 and its evidence, and the assembled Kogen release are outside this Intent.

Exact consumer contract (the names are fixed by the request):

```go
type IntentCustody struct {
    RunID  string
    Action string
}
func InspectIntentCustody(root, slug string, env []string) (IntentCustody, error)
```

`root` is the already-resolved checkout, `slug` the Intent slug and `env` the ordinary Git environment. A successful clear is the empty `IntentCustody{}` with a nil error. An owner result carries the exact native Build ID in `RunID` and a supported next action in `Action`; `inspect` (the existing `kogen intent inspect`) for the applicable Build is sufficient. Any error is never a clear.

How the read decides, from existing native records only (the checkpoint decoder and validity checks, checkout identity, the run directory layout, `result.json`, `facts/<run>.json`, `.kogen/local/recoveries/<run>.json` and Git):
- It looks at every run directory under `<root>/.kogen/local/runs`. A missing runs directory means no records.
- A record is the run's `checkpoint.json` decoded by the existing native checkpoint decoding. It is valid only when it decodes, its run id and run directory are the directory it was read from, its root and checkout identity are this checkout, and its slug agrees with the run's `result.json` and `facts/<run>.json` where those are readable.
- A record is relevant when its slug is the requested slug, or when its slug cannot be established (undecodable or absent checkpoint whose `facts/<run>.json` does not name another slug). A relevant record that is not valid is an error, never a clear. A valid record of another slug is unrelated and ignored.
- A valid relevant run is resolved (released) only by proof: (a) it is, or is an ancestor through the checkpoint `parent` links of, a run whose checkpoint is at the landed stage with the same landed-commit provenance the existing resume preflight demands (the commit exists and is an ancestor of or equal to HEAD, its parent is the run's start commit or it is the already-present form, its tree equals the last green pass tree, the last review tree equals it, the pass is green) and whose `result.json` outcome is landed or already present; or (b) it has a recovery receipt for its run id whose state is `cleaned` and whose archive manifest exists and hashes to the receipt's `manifest_sha256`. A status label in a facts, catalog or result file, or a copied or moved record that fails validity, is not proof.
- Every other valid relevant run is outstanding. When any run is outstanding the result is an owner naming an outstanding run with Action `inspect`; otherwise the result is a clear. A completed descendant therefore releases only its own ancestor chain; an unrelated unresolved run keeps its own ID even when completion removed the approval, because the read does not depend on the current approval file.

## Decisions
- The entry point is `func InspectIntentCustody(root, slug string, env []string) (IntentCustody, error)` with `type IntentCustody struct { RunID string; Action string }` in package `build`, exactly as the request states; a clear is `IntentCustody{}` with a nil error, an owner carries the exact native Build ID and Action `inspect`. (decision: D1, round 1) (evidence: build/resume.go; build/continuation.go; README.md) (source: request)
- The read never changes the checkout, runs Build or contacts a provider: it writes no file, creates no directory, takes no provider or network action and uses only read-only Git queries that cannot refresh the index. (decision: D2, round 1) (constraint: before and after the read the checkout, approval, index, Intent package, checkpoint and run records are byte-identical) (evidence: build/resume.go; build/facts.go) (source: request)
- The caller holds the ordinary exclusive Build lock and this read takes no second lock. (decision: D3, round 1) (constraint: the read returns while the caller's lock is held and never calls the lock acquisition) (evidence: build/resume.go; build/recover.go) (source: request)
- A changed or unreadable relevant record never clears: any relevant record that is undecodable, absent its checkpoint, of another run id or directory, of another checkout, or whose slug disagrees with its own result or facts record yields an error (or an owner), never an empty result. (decision: D4, round 1) (evidence: build/resume.go; build/stop.go; build/facts.go) (source: request)
- Existing native evidence is reused, not reimplemented: `decodeCheckpoint` and its validity checks, `fileIdentity`, the landed-commit provenance conditions of the resume preflight, `runOutcome`, and the recovery receipt written by `Recover`. (decision: D5, round 1) (evidence: build/resume.go; build/correction.go; build/recover.go) (source: request)
- Terminal and recovered lineages are proved by native checkpoint, Git and receipt evidence only; a copied record, a moved run directory or a status label alone is never proof, so a lineage whose only terminal evidence is such a record stays outstanding. (decision: D6, round 1) (evidence: build/resume.go; build/facts.go; build/recover.go) (source: request)
- Resolution follows the checkpoint `parent` chain: a proved landed or recovered run releases itself and its ancestors only, so a separate unresolved run keeps its own ID even when completion removed the approval. (decision: D7, round 1) (evidence: build/resume.go; build/core_state.go) (assumption: the user accepts the `parent` chain as the meaning of lineage, so a sibling branch of an earlier ancestor is not released by another branch landing) (source: request)
- When several runs are outstanding the result names one of them; the request does not say which, and the acceptance accepts any outstanding run's ID. (decision: D8, round 1) (evidence: build/core_state.go) (source: request)
- The supported next action is `inspect` for the applicable Build, which the request says is sufficient. (decision: D9, round 1) (evidence: build/facts.go) (source: request)
- Tests use the existing package Go fixture harness only (isolated repositories, scripted fake provider, the native `Build`, `Resume` and `Recover`), driving the API directly: the acceptance fixture is a Go test copied into the `build` package for the run, like the existing corrected-candidate acceptance. No test-only adapter, runtime marker or custom JSON is added. (decision: D10, round 1) (evidence: build/helper_test.go; build/noprogress_test.go; build/recover_test.go; features/steps/resume-with-authorized-corrected-candidate__driver/run.cjs) (source: request)
- Literal assertions are limited to the defined API, the native run IDs the fixtures create and the supported actions (`inspect`, `resume`, `recover`); the on-disk record shapes are never asserted by literal except in the fixtures' deliberate tampering. (decision: D11, round 1) (evidence: build/helper_test.go) (source: request)
- Shaper-chosen definitions not stated by the request: which records are relevant, the landed and recovered proof conditions above and the parent-chain lineage. (decision: D12, round 1) (evidence: build/resume.go; build/recover.go) (assumption: the user accepts these definitions of relevance and proof as the reading of "existing native checkpoint decoding, ownership, lineage and terminal/recovery evidence") (source: request)
- The terminal-record observer binds the native child ID and path: the fixture discovers the new child by comparing run IDs across the actual Resume, requires its real parent, root, landed stage, commit and landed outcome, and moves that actual child in an isolated one-lineage fixture. The terminal pass is the standard Go test pass line, not a printed sentinel. No product API, fixture bridge or success sentinel is added. (decision: D13, round 2) (evidence: build/helper_test.go; build/resume.go; build/correction.go) (source: request)

## Source comparison
- addressed: stopped scripted-provider Build in the same checkout owning the same contract returns its native run ID and a supported action — scenario 1 (D1, D9).
- addressed: an unreadable or changed relevant record returns an owner or an error, never a clear — scenario 2 (D4).
- addressed: an unrelated slug, a different checkout and a proved completed or recovered lineage each return a clear — scenario 3 (D5, D6).
- addressed: a completed descendant releases only its own lineage, a separate unresolved Build still returns its own ID, and a copied record or status label alone is not terminal evidence — scenarios 2 and 4 (D6, D7).
- addressed: before/after exact equality of checkout, approval, index, package, checkpoint and run records, no provider request, no second lock — scenario 5 (D2, D3).
- addressed (correction, round 2): the terminal-record observer in scenario 4 now moves the actual landed child, not the stopped parent, found by run-ID comparison across Resume and verified by its checkpoint; the two-lineage case still proves the unrelated owner is kept, and an isolated one-lineage case proves a moved child is not clear and the restored child clears (D13). Pass is the standard Go `--- PASS: TestBCBSR` line instead of BCBSR_PASS.
- unchanged by correction: the five outcomes, scenario names, wrong-implementation controls and their names, Studio request r2, the direct native Go API and the current behavior scope.
- omitted by request: the Shaping consumer, held Shaping Build 02fcd759, the assembled Kogen release pin, any CLI, runtime marker, custom JSON or workflow change.
- literals chosen by the Shaper, not stated by the request: the relevance and proof rules and the parent-chain lineage (D7, D12).

## Tests
- A stopped Build in the same checkout returns its run ID and a supported action: fixture case `owner` through `InspectIntentCustody` (scenario)
- An unreadable, absent, moved, re-slugged, re-rooted or label-only-terminal record never clears: fixture case `unsafe` (integration)
- An unrelated slug, a different checkout, a completed lineage and a recovered lineage each clear: fixture case `clear` (integration)
- A completed descendant releases only its own lineage, a separate unresolved Build keeps its ID, and a moved terminal record is not proof: fixture case `lineage` (integration)
- The read leaves every record byte-identical, makes no provider request and takes no second lock: fixture case `readonly` (integration)

## Feasibility
- none
