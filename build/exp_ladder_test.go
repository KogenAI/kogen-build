package build

import (
	"context"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

func ldNeverGreen(cfg *project.Config) {
	cfg.Checks = []project.Check{{Name: "never-green", Run: "exit 1"}}
}

func TestExpLadderNoGateAndNoReviewLandWithoutChecksOrReview(t *testing.T) {
	t.Setenv("KOGEN_EXP", "LD-NOGATE,LD-NOREVIEW")
	e := newEnv(t, ldNeverGreen)
	e.prov.then(landScript(e.prov)...)
	calls := 0
	a := e.build(func(in *Input) { in.Reviewer = blockingReviewer(&calls) })
	if a.exit != 0 || a.err != nil {
		t.Fatalf("exit %d err %v\n%s\n%s", a.exit, a.err, a.out, a.errs)
	}
	eq(t, "reviews", calls, 0)
	eq(t, "builder rounds", e.prov.count(), 1)
	eq(t, "committed", e.gitOut("show", "HEAD:app.txt"), "candidate")
}

func TestExpLadderNoGateKeepsReview(t *testing.T) {
	t.Setenv("KOGEN_EXP", "LD-NOGATE")
	e := newEnv(t, ldNeverGreen)
	e.prov.then(landScript(e.prov)...)
	rev := &scriptedReviewer{review: func(ctx context.Context, b *Attempt, pass verify.Pass) (Approved, error) {
		return approve(b, pass), nil
	}}
	a := e.build(func(in *Input) { in.Reviewer = rev })
	if a.exit != 0 || a.err != nil {
		t.Fatalf("exit %d err %v\n%s\n%s", a.exit, a.err, a.out, a.errs)
	}
	eq(t, "reviews", len(rev.passes), 1)
	if !rev.passes[0].Green || len(rev.passes[0].Checks) != 0 {
		t.Fatalf("pass %+v", rev.passes[0])
	}
}

func TestExpLadderNoStopFeedsEveryReviewBlockerBack(t *testing.T) {
	t.Setenv("KOGEN_EXP", "LD-NOSTOP")
	e := newEnv(t)
	for i := 0; i < 3; i++ {
		e.prov.then(landScript(e.prov)...)
	}
	calls := 0
	rev := &scriptedReviewer{review: func(ctx context.Context, b *Attempt, pass verify.Pass) (Approved, error) {
		calls++
		if calls < 3 {
			b.Review++
			e := sys.Fail("candidate", "review_blocked", "blocked", 1)
			e.Lines = []string{"review: app.txt:1: wrong"}
			return Approved{}, e
		}
		return approve(b, pass), nil
	}}
	a := e.build(func(in *Input) { in.Reviewer = rev })
	if a.exit != 0 || a.err != nil {
		t.Fatalf("exit %d err %v\n%s\n%s", a.exit, a.err, a.out, a.errs)
	}
	eq(t, "reviews", calls, 3)
	eq(t, "builder rounds", e.prov.count(), 3)
}

func TestExpLadderNoStopCommitsAfterAnInvalidReview(t *testing.T) {
	t.Setenv("KOGEN_EXP", "LD-NOSTOP")
	e := newEnv(t)
	e.prov.then(landScript(e.prov)...)
	rev := &scriptedReviewer{review: func(ctx context.Context, b *Attempt, pass verify.Pass) (Approved, error) {
		return Approved{}, sys.Fail("candidate", "review_invalid", "no valid verdict", 1)
	}}
	a := e.build(func(in *Input) { in.Reviewer = rev })
	if a.exit != 0 || a.err != nil {
		t.Fatalf("exit %d err %v\n%s\n%s", a.exit, a.err, a.out, a.errs)
	}
	if !strings.Contains(a.out.String(), "without a valid verdict") {
		t.Fatalf("note missing: %s", a.out)
	}
}

func TestExpLadderNoteNamesTheStop(t *testing.T) {
	note, ok := ldNote(sys.Fail("candidate", "no_progress", "four identical passes", 1))
	if !ok || !strings.Contains(note, "candidate/no_progress") || !strings.Contains(note, "not a stop") {
		t.Fatalf("note %q", note)
	}
	if _, ok := ldNote(context.Canceled); ok {
		t.Fatal("a cancellation is not a stop to turn into a note")
	}
}
