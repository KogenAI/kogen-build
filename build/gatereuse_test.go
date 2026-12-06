package build

import (
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-executor/executor"
)

// gateRuns lands a Build whose independent review edits app.txt to reviewed (nothing when it
// is empty) and returns the executions of the one configured check.
func gateRuns(t *testing.T, reviewed string) []string {
	t.Helper()
	e, log := reuseEnv(t, project.Check{Name: "unit", Run: `echo unit >> "$KBO_LOG"`})
	e.useLineup("")
	f := newLineupExec(t)
	f.review = func(n int, root string, in executor.Input, task executor.Task) (executor.RoundResult, error) {
		if reviewed != "" {
			lineupWriteApp(t, root, reviewed)
		}
		return executor.RoundResult{Structured: verdictJSON("approve")}, nil
	}
	a := e.build(withLineup(f))
	if a.exit != 0 {
		t.Fatalf("exit %d\n%s", a.exit, a.shown())
	}
	return executionsOf(t, log)
}

func TestAReviewThatChangesNothingDoesNotRerunTheGate(t *testing.T) {
	t.Parallel()
	// The baseline runs the check on the start tree; pass 1 runs it once on the candidate.
	eq(t, "executions", gateRuns(t, ""), []string{"unit", "unit"})
}

func TestAReviewThatChangesTheTreeRerunsTheGate(t *testing.T) {
	t.Parallel()
	eq(t, "executions", gateRuns(t, "repaired\n"), []string{"unit", "unit", "unit"})
}
