package build

import (
	"reflect"
	"testing"

	"github.com/KogenAI/kogen-verification/verify"
)

func TestFailureReferenceUsesOnlyTheRecordedPass(t *testing.T) {
	b := &Attempt{State: State{Run: &Run{ID: "attempt"}}}
	pass := &verify.Pass{N: 2, Tree: "tree", Failing: []string{"not run", "pending", "tidy"}, NotRun: []string{"pending"}, Checks: []verify.CommandResult{{Name: "tidy", Status: 7}}}
	want := map[string]any{"kind": "verification_failure", "run_id": "attempt", "pass": 2, "tree": "tree", "check": "tidy", "status": 7}
	if got := b.failureReference(pass); !reflect.DeepEqual(got, want) {
		t.Fatalf("reference = %#v, want %#v", got, want)
	}
	pass.Checks = nil
	want["status"] = nil
	if got := b.failureReference(pass); !reflect.DeepEqual(got, want) {
		t.Fatalf("unknown status = %#v, want %#v", got, want)
	}
	pass.NotRun = append(pass.NotRun, "tidy")
	if got := b.failureReference(pass); got != nil {
		t.Fatalf("not-run evidence = %#v", got)
	}
}

func TestFailureReferenceAcceptanceAndSetupStatus(t *testing.T) {
	b := &Attempt{State: State{Run: &Run{ID: "attempt"}}}
	p := &verify.Pass{N: 1, Tree: "tree", Failing: []string{"acceptance"}, Acceptance: &verify.Acceptance{Status: 3}}
	want := map[string]any{"kind": "verification_failure", "run_id": "attempt", "pass": 1, "tree": "tree", "check": "acceptance", "status": 3}
	if got := b.failureReference(p); !reflect.DeepEqual(got, want) {
		t.Fatalf("acceptance = %#v", got)
	}
	p.Failing = []string{"setup"}
	p.Setup = []verify.CommandResult{{Name: "setup", Status: 4}}
	want["check"] = "setup"
	want["status"] = 4
	if got := b.failureReference(p); !reflect.DeepEqual(got, want) {
		t.Fatalf("setup = %#v", got)
	}
}
