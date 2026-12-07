package build

import (
	"strings"

	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// Ablation-ladder switches (experiment branch only, never released). They approximate the arms of
// the ladder in the hill-climb plan:
//
//	LD-NOGATE   no Build checks: no baseline run, no fixers, and every verification pass is a green
//	            pass of the candidate tree with nothing run (L1, L2, L3).
//	LD-NOREVIEW no independent review: the green pass is approved as it stands (L1, L2).
//	LD-NOSTOP   every stop of the builder loop becomes a note handed to the builder (L5): the
//	            identical-failure and no-edit stops, the review verdict "changes", a review that ends
//	            without a valid verdict (committed with a note), and the executor round cap (raised
//	            to ldRoundCeiling, which still ends an attempt that never finishes).
const ldRoundCeiling = 20

// ldNote is the text that hands a stop to the builder as a note.
func ldNote(err error) (string, bool) {
	e, ok := sys.AsError(err)
	if !ok {
		return "", false
	}
	text := "Note: Kogen would have stopped this Build here (" + e.Class + "/" + e.Reason + "): " + e.Detail
	if len(e.Lines) > 0 {
		text += "\n" + strings.Join(e.Lines, "\n")
	}
	return text + "\nThis is not a stop. Take a different approach and call finish again.", true
}

// ldGreenPass is a pass of the candidate tree that ran nothing.
func (b *Attempt) ldGreenPass() (verify.Pass, error) {
	tree, err := snapshotTree(b.repo, b.Start, b.Excluded)
	if err != nil {
		return verify.Pass{}, err
	}
	b.Pass++
	pass := verify.Pass{N: b.Pass, Clean: true, Green: true, Tree: tree}
	b.LastPass = &pass
	return pass, b.Track()
}

// ldApprove approves a pass without a review, or after one that gave no valid verdict.
func (b *Attempt) ldApprove(pass verify.Pass, note string) Approved {
	b.Review++
	rec := ReviewRecord{N: b.Review, Verdict: "approve", Tree: pass.Tree, Findings: []map[string]any{}}
	if note != "" {
		rec.Findings = append(rec.Findings, map[string]any{"severity": "note", "path": nil, "line": nil, "message": note})
	}
	b.LastReview = &rec
	return Approved{Pass: pass, Review: rec}
}
