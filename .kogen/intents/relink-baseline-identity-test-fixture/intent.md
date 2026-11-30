# Use a re-linked executable in the baseline

Slug: relink-baseline-identity-test-fixture
Model: not applicable — the change edits one test fixture and has no state of its own
Acceptance:
- .kogen/intents/relink-baseline-identity-test-fixture/acceptance.feature
- features/steps/relink-baseline-identity-test-fixture__steps.js

The existing TestBaselinePerBaseIdentity in build/baseline_cache_test.go proves that different executable bytes change the baseline identity. Its second input is currently the first test executable with one byte appended, which a signed macOS executable cannot launch (SIGKILL, Code Signature Invalid). The test must instead compare two valid Go-linked test executables: run the original test binary, build a second test binary with `go test -c` and a distinct linker build ID (`-ldflags=-buildid=kogen-baseline-identity-relinked`), move it onto the same executable path, and run it again. The full go-test check stays enabled.

Scope is build/baseline_cache_test.go only. Every existing assertion stays, including the `one == two` failure `executable bytes ignored`. The executable path, arguments, environment and repository stay the same for both runs of the final comparison. No platform skip, no production source, policy, runtime configuration or held Build change, no signing workaround and no new dependency.

Already-proved evidence (not re-run by acceptance): the exact patch below passed `GOFLAGS=-trimpath go test -count=1 -run '^TestBaselinePerBaseIdentity$' -v ./build` on macOS arm64, and the re-linked binary passed strict macOS code-signature verification. Unix uses the same Go re-link. The removed lines in the patch are reference evidence of the old behavior, never behavior to restore.

The proven source patch to reuse, byte for byte:

```diff
diff --git a/build/baseline_cache_test.go b/build/baseline_cache_test.go
index a360a6b..93fd27e 100644
--- a/build/baseline_cache_test.go
+++ b/build/baseline_cache_test.go
@@ -227,12 +227,13 @@ func TestBaselinePerBaseIdentity(t *testing.T) {
 	if err != nil {
 		t.Fatal(err)
 	}
-	childPath := filepath.Join(t.TempDir(), "identity-test")
-	runChild := func(bytes []byte) string {
+	dir := t.TempDir()
+	childPath := filepath.Join(dir, "identity-test")
+	if err := os.WriteFile(childPath, binary, 0755); err != nil {
+		t.Fatal(err)
+	}
+	runChild := func() string {
 		t.Helper()
-		if err := os.WriteFile(childPath, bytes, 0755); err != nil {
-			t.Fatal(err)
-		}
 		cmd := exec.Command(childPath, "-test.run=^TestBaselinePerBaseIdentity$", "-test.v")
 		cmd.Env = append(os.Environ(), "BASELINE_ID_CHILD="+root)
 		out, err := cmd.CombinedOutput()
@@ -247,8 +248,18 @@ func TestBaselinePerBaseIdentity(t *testing.T) {
 		t.Fatalf("missing child identity: %s", out)
 		return ""
 	}
-	one := runChild(binary)
-	two := runChild(append(append([]byte(nil), binary...), 0))
+	one := runChild()
+	// Run two valid test binaries at the same path. Appending bytes to a signed
+	// executable makes macOS's launch check reject the second fixture before it runs.
+	replacement := filepath.Join(dir, "relinked-test")
+	link := exec.Command("go", "test", "-c", "-ldflags=-buildid=kogen-baseline-identity-relinked", "-o", replacement)
+	if out, err := link.CombinedOutput(); err != nil {
+		t.Fatalf("relink identity fixture: %v: %s", err, out)
+	}
+	if err := os.Rename(replacement, childPath); err != nil {
+		t.Fatal(err)
+	}
+	two := runChild()
 	if one == two {
 		t.Fatal("executable bytes ignored")
 	}
```

## Decisions
- Only build/baseline_cache_test.go changes; the child path name, arguments (`-test.run=^TestBaselinePerBaseIdentity$`, `-test.v`) and environment (`BASELINE_ID_CHILD=<repo root>`) are the same for both runs; TestBaselinePerBaseIdentity writes the test executable once to childPath, runs it, builds a second test binary with go test -c and -ldflags=-buildid=kogen-baseline-identity-relinked, renames it onto childPath and runs it again; the one == two assertion and every existing assertion stay. (constraint: no production source, policy, runtime configuration or held Build change) (constraint: no platform skip, signing workaround or disabled test) (constraint: every existing assertion is preserved) (constraint: same child path, arguments and environment for both runs) (evidence: build/baseline_cache_test.go) (source: request)
- Acceptance is one source-scope scenario using a small JavaScript step with fs and assert: one step passes on the pristine source (guard, failure text, single common child invocation, arguments, environment, path, no skip, every HEAD assertion message, only the test file changed) and one step fails on the pristine source (go test -c re-link with a nonempty -ldflags=-buildid= value, os.Rename onto childPath between the two runs, one write of the unmodified bytes, no appended bytes). (decision: D2, round 1) (evidence: build/baseline_cache_test.go) (source: request)
- Acceptance launches no Go, applies no production overlay and does not duplicate the full suite; the configured `GOFLAGS=-trimpath go test ./...` exercises TestBaselinePerBaseIdentity, and native Verify runs every configured check and independent Review on the final exact tree. (evidence: build/baseline_cache_test.go) (assumption: the configured go-test check is assumed to run the existing test on the delivery platform; this shaping did not run it) (source: request)
- Controls: the correct control is the exact supplied patch; each wrong control breaks one property (append instead of re-link, no build ID, production edit, no rename, platform skip, dropped one == two guard). (evidence: build/baseline_cache_test.go) (assumption: the control patch hunks were authored against the test file at HEAD and not applied by this shaping; Kogen's control runs decide whether they apply) (source: request)
- Only build/baseline_cache_test.go changes; the child path name, arguments (-test.run=^TestBaselinePerBaseIdentity$, -test.v) and environment (BASELINE_ID_CHILD=<repo root>) are the same for both runs; TestBaselinePerBaseIdentity writes the test executable once to childPath, runs it, builds a second test binary with go test -c and -ldflags=-buildid=kogen-baseline-identity-relinked, renames it onto childPath and runs it again; the one == two assertion and every existing assertion stay. (decision: D1, round 1) (constraint: no production source, policy, runtime configuration or held Build change) (constraint: no platform skip, signing workaround or disabled test) (constraint: every existing assertion is preserved) (constraint: same child path, arguments and environment for both runs) (evidence: build/baseline_cache_test.go) (source: request)
- Acceptance launches no Go, applies no production overlay and does not duplicate the full suite; the configured GOFLAGS=-trimpath go test ./... exercises TestBaselinePerBaseIdentity. (decision: D3, round 1) (evidence: build/baseline_cache_test.go) (assumption: The configured go-test check from the prompt's project configuration is assumed to run the existing test on the delivery platform; this shaping did not run it.) (source: request)
- Controls: the correct control is the exact supplied patch; wrong controls each break one property (append instead of re-link, no build ID, production edit, no rename, platform skip, dropped one == two guard). (decision: D4, round 1) (evidence: build/baseline_cache_test.go) (assumption: The control patch hunks were authored against the test file at HEAD and not applied by this shaping; Kogen's control runs decide whether they apply.) (source: request)

## Source comparison
- Scope only build/baseline_cache_test.go, preserve every existing assertion, same path/arguments/environment/repository, re-link with a distinct Go linker build ID and move into the same path, no platform skip, no production dependency or change: addressed by the one scenario "The identity test source re-links instead of appending bytes", its two steps and the verbatim patch in this Intent.
- Exact patch and evidence command `GOFLAGS=-trimpath go test -count=1 -run '^TestBaselinePerBaseIdentity$' -v ./build` plus strict macOS code-signature pass: retained verbatim as already-proved evidence; not re-run by acceptance; native Verify supplies the dynamic evidence.
- Configured Verify suite `GOFLAGS=-trimpath go test ./...`: unchanged and exercises TestBaselinePerBaseIdentity.
- Keep the existing `one == two` failure and common child invocation: addressed by the pristine-passing step.
- No omitted or conflicting points.

## Tests
- the identity test keeps its guard, failure text and child invocation, and re-links the second executable with a distinct build ID at the same path with no appended bytes: one acceptance source-scope scenario (scenario)
- the re-linked executable yields a different identity and the full behavior holds: the existing TestBaselinePerBaseIdentity under the configured go-test check (existing)

## Feasibility
- none
