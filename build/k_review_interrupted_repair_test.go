package build

import (
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
)

// TestKReviewInterruptedKeepsRepair: a native review that edited the checkout and was interrupted
// (SIGINT) keeps its exact repair at a review-only checkpoint, uncommitted; an explicit resume
// verifies that repair and starts one fresh review of it, landing it without replaying Shape or
// Build and without discarding the repair.
func TestKReviewInterruptedKeepsRepair(t *testing.T) {
	t.Parallel()
	e := newEnv(t, func(c *project.Config) {
		c.Checks = []project.Check{{Name: "app-bytes", Run: "cat app.txt"}}
	})
	f := e.prov
	f.then(landScript(f)...)
	f.then(f.calls(writeApp("review repair\n")...))
	opened := make(chan struct{})
	f.then(hang(opened))
	start := e.head()
	a, done := e.startReviewed()
	<-opened
	a.s.Interrupt("SIGINT")
	<-done
	eq(t, "exit", a.exit, 130)
	id := e.onlyRun()
	eq(t, "stage", e.checkpointStage(id), StageReviewOnly)
	eq(t, "the repair is retained", e.read("app.txt"), "review repair\n")
	eq(t, "head", e.head(), start)
	eq(t, "no commit when interrupted", e.commitsSince(start), "0")
	eq(t, "discard events", len(eventsNamed(e.events(id), "review_edits_discarded")), 0)
	eq(t, "outcome", e.result(id)["outcome"], any("interrupted"))

	// Explicit resume verifies the retained repair and one fresh review approves and lands it,
	// with no Shape or Build replay and no discard.
	f.then(submit(f, "approve", finding("note", "fine")))
	requests := f.count()
	r := e.resumeReviewed(id)
	if r.exit != 0 {
		t.Fatalf("resume exit %d\n%s", r.exit, r.shown())
	}
	child := e.childRun(id)
	events := e.events(child)
	readRepair := false
	for _, ev := range events {
		if ev["event"] == "command_result" && ev["name"] == "app-bytes" && ev["output"] == "review repair\n" {
			readRepair = true
		}
	}
	if !readRepair {
		t.Fatal("Verify did not read the retained repair bytes")
	}
	eq(t, "discard events", len(eventsNamed(events, "review_edits_discarded")), 0)
	eq(t, "committed app.txt", e.gitOut("show", "HEAD:app.txt"), "review repair")
	eq(t, "commits", e.commitsSince(start), "1")
	eq(t, "the repair was verified", e.result(child)["passes"], any(float64(2)))
	eq(t, "only the original builder request", f.count()-len(f.reviewRequests()), 1)
	eq(t, "one fresh reviewer request and no Shape or Build requests", f.count()-requests, 1)
}

// Provider interruption after an owned edit must stop at the same safe boundary as a signal.
func TestKReviewProviderKeepsRepair(t *testing.T) {
	e := newEnv(t)
	f := e.prov
	f.then(landScript(f)...)
	f.then(f.calls(writeApp("review repair\n")...), failure(400, "invalid_request_error", "provider interrupted"))
	start := e.head()
	a := e.reviewed()
	contains(t, "provider error", a.shown(), "provider/refused")
	id := e.onlyRun()
	eq(t, "checkpoint", e.checkpointStage(id), StageReviewOnly)
	eq(t, "repair", e.read("app.txt"), "review repair\n")
	eq(t, "head", e.head(), start)
	f.then(submit(f, "approve"))
	r := e.resumeReviewed(id)
	if r.exit != 0 {
		t.Fatalf("resume: %s", r.shown())
	}
	eq(t, "landed repair", e.gitOut("show", "HEAD:app.txt"), "review repair")
}
