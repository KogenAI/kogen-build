package build

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// Recovery proof binds the exact native run: a receipt or archive manifest naming another
// Build never retires this one (the recovery-receipt correction of the custody read).

// custodyOtherID is a well-formed Build id different from id.
func custodyOtherID(id string) string {
	if id == "01000000" {
		return "02000000"
	}
	return "01000000"
}

// custodyTamperJSON rewrites one JSON record through mutate and returns the exact bytes written.
func custodyTamperJSON(t *testing.T, path string, mutate func(map[string]any)) []byte {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	mutate(m)
	out, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, out, 0o600); err != nil {
		t.Fatal(err)
	}
	return out
}

// custodyRecoveredFixture is a blocked Build recovered into a new archive, whose genuine
// receipt clears the custody read.
func custodyRecoveredFixture(t *testing.T) (*env, string, string) {
	t.Helper()
	e, id := blocked(t, "true")
	archive := filepath.Join(physical(t, t.TempDir()), "archive")
	if r := e.recover(id, archive); r.exit != 0 {
		t.Fatalf("fixture Recover exited %d\n%s", r.exit, r.shown())
	}
	if got, err := InspectIntentCustody(e.root, testSlug, e.git); err != nil || got != (IntentCustody{}) {
		t.Fatalf("genuine recovery receipt: want a clear, got %+v and error %v", got, err)
	}
	return e, id, archive
}

func TestCustodyRecoveryReceiptBindsItsRun(t *testing.T) {
	t.Parallel()
	e, id, _ := custodyRecoveredFixture(t)
	receipt := filepath.Join(e.root, ".kogen/local/recoveries", id+".json")
	custodyTamperJSON(t, receipt, func(m map[string]any) { m["build"] = custodyOtherID(id) })
	got, err := InspectIntentCustody(e.root, testSlug, e.git)
	if err == nil && got == (IntentCustody{}) {
		t.Fatal("a receipt naming another run still retired this Build")
	}
	if err != nil {
		t.Fatalf("unexpected error %v", err)
	}
	if got.RunID != id || got.Action != "inspect" {
		t.Fatalf("owner %+v, want the outstanding Build %s with action inspect", got, id)
	}
}

func TestCustodyRecoveryManifestBindsItsRun(t *testing.T) {
	t.Parallel()
	e, id, archive := custodyRecoveredFixture(t)
	// Change only the manifest's build field and re-publish its hash in the receipt, so the
	// receipt still names this run and the manifest still hashes to the receipt's hash.
	manifest := custodyTamperJSON(t, filepath.Join(archive, "manifest.json"), func(m map[string]any) {
		m["build"] = custodyOtherID(id)
	})
	custodyTamperJSON(t, filepath.Join(e.root, ".kogen/local/recoveries", id+".json"), func(m map[string]any) {
		m["manifest_sha256"] = sha(manifest)
	})
	got, err := InspectIntentCustody(e.root, testSlug, e.git)
	if err == nil && got == (IntentCustody{}) {
		t.Fatal("a manifest binding another run still retired this Build")
	}
	if err != nil {
		t.Fatalf("unexpected error %v", err)
	}
	if got.RunID != id || got.Action != "inspect" {
		t.Fatalf("owner %+v, want the outstanding Build %s with action inspect", got, id)
	}
}

// A readable checkpoint naming the requested slug remains relevant even if its facts
// disagree; an empty facts slug does not identify an unrelated Intent either.
func TestCustodyConflictingFactsNeverClear(t *testing.T) {
	e, id := blocked(t, "true")
	facts := filepath.Join(e.root, ".kogen/local/facts", id+".json")
	custodyTamperJSON(t, facts, func(m map[string]any) { m["slug"] = "other-slug" })
	if got, err := InspectIntentCustody(e.root, testSlug, e.git); err == nil && got == (IntentCustody{}) {
		t.Fatal("conflicting facts cleared relevant checkpoint")
	}
	checkpoint := e.runPath(id, "checkpoint.json")
	if err := os.WriteFile(checkpoint, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	custodyTamperJSON(t, facts, func(m map[string]any) { m["slug"] = "" })
	if got, err := InspectIntentCustody(e.root, testSlug, e.git); err == nil && got == (IntentCustody{}) {
		t.Fatal("empty facts slug cleared unreadable checkpoint")
	}
}
