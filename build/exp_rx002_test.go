package build

import (
	"context"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// blockingReviewer returns a "changes" verdict as review_blocked on every review, counting them.
func blockingReviewer(calls *int) *scriptedReviewer {
	return &scriptedReviewer{review: func(ctx context.Context, b *Attempt, pass verify.Pass) (Approved, error) {
		*calls++
		b.Review++
		b.LastReview = &ReviewRecord{N: b.Review, Verdict: "changes", Tree: pass.Tree, Findings: []map[string]any{
			{"severity": "blocking", "path": "app.txt", "line": float64(1), "message": "wrong"}}}
		e := sys.Fail("candidate", "review_blocked", "the reviewer could not resolve a substantive blocker within the approved Intent; edits are left in place", 1)
		e.Lines = []string{"review: app.txt:1: wrong"}
		return Approved{}, e
	}}
}

func TestExpRX002ReviewChangesFeedsBuilderOnce(t *testing.T) {
	t.Run("on", func(t *testing.T) {
		t.Setenv("KOGEN_EXP", "RX-002")
		e := newEnv(t)
		e.prov.then(landScript(e.prov)...)
		e.prov.then(landScript(e.prov)...)
		calls := 0
		start := e.head()
		a := e.build(func(in *Input) { in.Reviewer = blockingReviewer(&calls) })
		wantStop(t, a, "candidate/review_blocked")
		eq(t, "reviews", calls, 2)
		eq(t, "builder rounds", e.prov.count(), 2)
		fed := false
		for _, o := range e.prov.toolOutputs() {
			if strings.Contains(o, "review: app.txt:1: wrong") {
				fed = true
			}
		}
		if !fed {
			t.Fatalf("blocker lines not fed to the builder: %q", e.prov.toolOutputs())
		}
		eq(t, "head", e.head(), start)
	})
	t.Run("off", func(t *testing.T) {
		t.Setenv("KOGEN_EXP", "")
		e := newEnv(t)
		e.prov.then(landScript(e.prov)...)
		calls := 0
		a := e.build(func(in *Input) { in.Reviewer = blockingReviewer(&calls) })
		wantStop(t, a, "candidate/review_blocked")
		eq(t, "reviews", calls, 1)
		eq(t, "builder rounds", e.prov.count(), 1)
	})
}
