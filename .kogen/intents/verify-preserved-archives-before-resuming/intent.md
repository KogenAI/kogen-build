# Verify archives before resuming reconstruction

Slug: verify-preserved-archives-before-resuming
Model: .kogen/intents/verify-preserved-archives-before-resuming/model.qnt invariants=HoldBeforeEffects,VerifyBeforeAdvance,ResumeRecordedPhase,CreateOnce seed=17 samples=100 steps=8
Acceptance:
- .kogen/intents/verify-preserved-archives-before-resuming/acceptance.feature
- features/steps/verify-preserved-archives-before-resuming__steps.js
- features/steps/verify-preserved-archives-before-resuming__observer.js
- features/steps/verify-preserved-archives-before-resuming__driver/run.cjs

Bind archived evidence and receipts to the durable preservation record, and verify them before resuming a preserved or fenced reconstruction. Replace the manifest-existence-only resume check in `build/reconstruct.go` with verification of the preserved bytes. Include the manifest itself: a changed manifest cannot supply new authority for changed evidence or receipts. Damaged preservation must hold without advancing the durable record, repairing the archive, or creating an attempt or wake. Intact preservation continues from its recorded phase, retaining a previously fenced generation rather than restarting preservation or fencing.

This is a local reconstruction integrity fix, not a new reconstruction mode, setting, reset, automatic retry, provider call or permission to replace evidence. Keep existing archive adoption, created-record replay and read-only readback behavior; change only interrupted preserved/fenced resume and the preservation binding it needs.

## Decisions
- Resuming a reconstruction recorded in either the preserved or the fenced phase, with any archived file missing or changed from what the preservation record binds, produces a hold before any attempt or wake is created. (decision: D1, round 1) (evidence: build/reconstruct.go; build/reconstruct_test.go) (source: request)
- Record SHA-256 bindings for the manifest, evidence and every retained receipt when preservation becomes durable; verify actual archived bytes against that record before phase advancement, including revalidation under the existing Build lock. Missing preservation bindings cannot prove integrity and must hold without silently rebinding from the current archive. The archive's mutable manifest is not the source of trusted expected hashes on resume. (decision: D2, round 1) (evidence: build/reconstruct.go; README.md) (source: request)
- Resuming a reconstruction whose archived bytes all verify against the preservation record advances from the phase it recorded, and does not restart from an earlier phase. (decision: D3, round 1) (evidence: build/reconstruct.go; build/reconstruct_test.go) (source: request)
- The checks listed in /.kogen/project.yaml pass; native configured-check execution remains the authority for their results, while the Existing checks scenario guards the exact configured commands. (decision: D4, round 1) (evidence: .kogen/project.yaml) (source: request)

## Source comparison
- Addressed — Request Background identifies `/build/reconstruct.go` around lines 663–667 as an existence-only check. D1–D2 and Damaged archive replace that check for recorded preserved/fenced resumptions with durable byte binding and verification; the actual current block is `eligibility` at lines 664–669 of `build/reconstruct.go`.
- Addressed — Request Build 1 requires archived evidence and receipts to be bound to the durable preservation record and verified before resume. D2 includes all preserved files, including `manifest.json`; Damaged archive exercises missing files, changed bytes and coherent file/manifest rewrites with original evidence and source receipts still intact. Trusted expected hashes cannot be recovered from the damaged archive itself.
- Addressed — Acceptance 1 and exact scenario name Damaged archive: each fixture retains its durable record in preserved or fenced phase and resumes via the compiled `reconstruct` CLI. The observer checks a structured held result, no attempt or wake in the response or durable readback, unchanged record and unchanged damaged archive/source bytes.
- Addressed — Acceptance 2 and exact scenario name Intact archive: fixtures in both recorded phases resume through `reconstruct`; the observer checks created attempt/wake, original request/baseline binding, unchanged archive, same durable reconstruction identity, and retention of an already allocated fenced generation. The fenced fixture supplies `--stop-after preserved` to expose an erroneous restart at that earlier phase.
- Addressed — Acceptance 3 and exact scenario name Existing checks: acceptance.feature preserves format, compile, vet and go-test commands from `.kogen/project.yaml`; normal native verification must execute and pass them. The scenario does not substitute a configuration assertion for the native checks' results or run a second whole suite inside a 120-second acceptance step.
- Addressed — Supplied project conventions retain the standalone CLI, Problem20 seed identity, local Git fixture, receipt/evidence layout and interruption semantics from README.md and existing reconstruction tests. The helpers use only this Intent's own bindings and helpers under `features/steps/verify-preserved-archives-before-resuming__*`.
- Omitted — No requested behavior or supplied reproducing example is omitted. No cleanup, compatibility alias, new UI, new flag, provider/network integration or unrelated historical work is introduced. Existing archive adoption is still supported; it is not the recorded-resume route this request changes.

## Tests
- Damaged archive holds before any attempt or wake: extend the existing reconstruction resume coverage in build/reconstruct_test.go for both durable phases and the archive mutations declared by Damaged archive, using real temporary files and retaining the record; acceptance also reproduces these through the compiled CLI (regression)
- Intact archive advances from its recorded phase: keep TestReconstructResumesFromTheLastDurablePhase and exercise both recorded phases through Intact archive, preserving the already fenced generation and all archive bytes (scenario)
- Existing checks pass: the Existing checks scenario preserves the configured commands and native verification runs format, compile, vet and go-test from .kogen/project.yaml (existing)
- none: This operation resumes one reconstruction record, not a record collection; archive verification necessarily reads its preserved local files and has no data-store query or external-service operation whose work could grow per record.

## Feasibility
- Local tools and the existing intact-resume fixture work: Go 1.27.2, Node 24.21.0, go build -o /tmp/verify-preserved-archive-cli ./cmd/kogen-build and go test -count=1 -run '^TestReconstructResumesFromTheLastDurablePhase$' ./build succeeded. The focused existing test reported ok; this is baseline support, not evidence that damaged resume is fixed. (probe: exit 0, 38.8 s)
- Quint typecheck and a TypeScript-backend run of the conjunction of all four invariants succeeded with seed 17, 100 samples and 8 steps. (probe: exit 0, 2.7 s)
- evidence: {"id":"resume-observers","kind":"observer","inputs":["features/steps/verify-preserved-archives-before-resuming__driver/run.cjs"],"observers":["features/steps/verify-preserved-archives-before-resuming__observer.js"],"checks":[{"name":"good","command":"\"$KOGEN_NODE\" features/steps/verify-preserved-archives-before-resuming__driver/run.cjs good","exit":0,"output":"resume observers accepted real CLI fixtures\n"},{"name":"bad","command":"\"$KOGEN_NODE\" features/steps/verify-preserved-archives-before-resuming__driver/run.cjs bad","exit":1,"output":"resume observers rejected all bad controls\n"}]}
