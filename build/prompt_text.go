package build

// The fixed passages of the builder's opening message (chapter 04).
const (
	protectedIntro = `These files are the approved acceptance baseline. Approval freezes these bytes; it is not an exception or authorization to change them. write_file refuses them, and if any of them changes the Build stops at once without a commit:`

	manifestNotice = `Dependency manifests and lockfiles that are not in this baseline remain editable inputs for approved implementation changes. Their editable portions do not authorize weakening, removing or bypassing a configured check or changing actual verification configuration. Preserve all configured checks, their commands and the behavior they verify. Protection is whole-file: if a combined check-definition manifest is listed above, it cannot be edited for dependencies either.`

	sharedSupportNotice = `Shared test support is not edited unless the Intent names it: the files every test loads (the suite's entry or bootstrap file, shared helper and support modules, the test-environment configuration and dependency manifests) stay as they are, because an edit that makes your own tests pass can break other tests or the collection of results. When your tests need different behaviour from a shared helper, add a helper beside your own new test files (a new file, a local override, or inline code in the test) and leave the shared file byte-identical.`

	reuseExistingTestsNotice = `Change the current implementation and its owning tests in place. Find the existing test nearest the affected behavior first; update or extend it when it already owns the contract, and add a test only for a distinct, uncovered contract or regression. When the approved Intent retires behavior, delete the obsolete branches, helpers and tests that only served that behavior in the same change, and keep still-supported paths, negative tests, consumer contracts, and shared or protected files the Intent has not authorized changing; a protected-file contradiction uses the existing report_blocker path. Do not add a compatibility branch or a second implementation just to keep a stale assertion green. While debugging, run the smallest relevant check and preserve its exit status. Then call finish so Kogen's authoritative acceptance, configured checks and independent review run. Do not repeat an unchanged full suite by default; a broad run stays appropriate when the approved change or actual evidence requires it.`
)

// finishReminder ends the feedback of a red whole-Intent pass that goes back to the builder.
const finishReminder = `Reminder: finish means the whole approved Intent is implemented and every behavior it requires works through the real entry points that a user or an acceptance scenario reaches; helper-only or partially wired work will be red again.`
