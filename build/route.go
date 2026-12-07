package build

import (
	"context"
	"fmt"

	"github.com/KogenAI/kogen-coordinator/route"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// The outer routing of the candidate (verify → review → repair → commit, and the resume of a
// Build stopped at one of those steps) is kogen-coordinator's route. The Build keeps its
// implementation loop and feedback policy; steps are its phases as the routing drives them.

// steps is the Build's phases through route's narrow interface: the evidence is a verification
// pass, the approval what a review approved.
type steps struct{ b *Attempt }

var _ route.Steps[verify.Pass, Approved] = steps{}

// Verify is the whole-Intent pass. A builder pass (after a builder round) is also checked for a
// repeated host or base failure; a pass that only restarts verification after a drifted review
// is not. A red pass goes back to the builder as its feedback, with the unmoved-failing-set notice when it applies.
// After a builder round, the affected commands of the checks (project.Check.Affected) run first when the Build
// has no declared stages: a red affected pass is that feedback and the whole gate does not run; a green one is
// followed by the whole gate, which stays mandatory before review and commit.
func (s steps) Verify(ctx context.Context, builderPass bool) (verify.Pass, bool, string, error) {
	b := s.b
	if expOn("LD-NOGATE") {
		pass, err := b.Verify(ctx)
		return pass, err == nil, "", err
	}
	if builderPass {
		pass, feedback, red, err := b.affectedFirst(ctx)
		if err != nil {
			return verify.Pass{}, false, "", err
		}
		if red {
			return pass, false, feedback, nil
		}
	}
	pass, err := b.Verify(ctx)
	if err != nil {
		return verify.Pass{}, false, "", err
	}
	var stops []error
	if builderPass {
		stops = append(stops, b.hostOrBaseStop(pass))
	}
	if b.ext != nil {
		stops = append(stops, b.externalStalled("", pass))
	}
	stops = append(stops, b.repeatedFailure("", pass))
	stopNotes := ""
	for _, err := range stops {
		if err == nil {
			continue
		}
		note, ok := ldNote(err)
		if !ok || !expOn("LD-NOSTOP") {
			return verify.Pass{}, false, "", err
		}
		stopNotes += note + "\n\n" // LD-NOSTOP: a stop of the builder loop is a note
	}
	b.remember("", pass)
	editedNotice := stopNotes + b.unmovedNotice("", pass)
	if !pass.Green {
		b.Repairs++
		return pass, false, withNotice(editedNotice, b.PassFeedback(pass, "finish")), nil
	}
	return pass, true, "", nil
}

// Review is a fresh review of a green pass, with the Build's handling of a review that ends
// without a valid verdict.
func (s steps) Review(ctx context.Context, pass verify.Pass) (Approved, error) {
	b := s.b
	b.ReviewStart = pass.Tree
	if expOn("LD-NOREVIEW") {
		return b.ldApprove(pass, ""), b.Track()
	}
	approved, err := b.reviewWithRetry(ctx, func() (Approved, error) { return b.deps.reviewer().Review(ctx, b, pass) })
	if e, ok := sys.AsError(err); ok && expOn("LD-NOSTOP") && e.Class == "candidate" && e.Reason == "review_invalid" {
		// LD-NOSTOP: a review that ends without a valid verdict is a note; the green candidate is committed.
		return b.ldApprove(pass, "the independent review ended without a valid verdict"), b.Track()
	}
	if err != nil {
		return Approved{}, err
	}
	return approved, b.Track()
}

// Continue continues the review of the checkpoint.
func (s steps) Continue(ctx context.Context) (Approved, error) {
	b := s.b
	return b.reviewWithRetry(ctx, func() (Approved, error) { return b.deps.reviewer().Resume(ctx, b) })
}

// Continuable: only the review stage of an external reviewer cannot be continued.
func (s steps) Continuable() bool { return !s.b.externalReviewStage() }

// Fresh prepares the fresh review of a review-only checkpoint, or of the external review stage.
func (s steps) Fresh(ctx context.Context, stage string) (verify.Pass, error) {
	if stage == StageReviewOnly {
		return s.b.reviewOnlyFresh(ctx)
	}
	return s.b.externalReviewFresh()
}

// Approved is the saved approval of a commit_failed checkpoint.
func (s steps) Approved(context.Context) (Approved, error) {
	b := s.b
	pass, review := *b.LastPass, *b.LastReview
	b.s.Puts(fmt.Sprintf("finishing the commit of the candidate verified in pass %d and approved in review %d, "+
		"with no builder round, no review and no rerun of its checks", pass.N, review.N))
	return Approved{Pass: pass, Review: review}, nil
}

func (s steps) Commit(ctx context.Context, ap Approved, restart bool) (bool, error) {
	return s.b.commitApproved(ctx, ap, restart)
}
