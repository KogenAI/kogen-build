package build

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func proseHandler(text string) handler {
	return sse(map[string]any{"type": "message", "role": "assistant", "id": "m-" + text[:3],
		"content": []any{map[string]any{"type": "output_text", "text": text}}})
}

// A builder that ends a turn in prose while the acceptance is red is sent the whole red list
// with its count and continues; the text-only turn never counts toward a stop.
func TestGoalAnswersATextOnlyTurnWithTheRedListAndTheBuildLands(t *testing.T) {
	t.Setenv("KOGEN_GOAL_LOOP", "on")
	e := newEnv(t)
	e.prov.then(
		e.prov.calls("write_file", map[string]any{"path": "app.txt", "content": "red\n"}),
		proseHandler("I cannot truthfully call finish on this evidence."),
		proseHandler("Still unsure."),
		e.prov.calls("write_file", map[string]any{"path": "app.txt", "content": "candidate\n"}, "finish", map[string]any{"summary": "done"}),
	)
	a := e.build()
	if a.exit != 0 {
		t.Fatalf("exit %d\n%s", a.exit, a.shown())
	}
	var sent int
	for _, r := range e.prov.rawRequests() {
		if strings.Contains(string(r), "Goal not met: 2 remaining.") {
			sent++
		}
	}
	if sent == 0 {
		t.Fatalf("no request carried the red list with its count\n%s", a.errs.String())
	}
	eq(t, "outcome", e.result(e.onlyRun())["outcome"], any("landed"))
}

// With the tree and the red list unchanged, Kogen tries the list again, a fresh conversation
// with the diff and the red list, and a fresh conversation at the next stronger effort, then stops.
func TestGoalLadderEndsInAFreshConversationAtAStrongerEffortThenStops(t *testing.T) {
	t.Setenv("KOGEN_GOAL_LOOP", "on")
	e := newEnv(t)
	e.prov.then(
		e.prov.calls("write_file", map[string]any{"path": "app.txt", "content": "red\n"}),
		proseHandler("one"), proseHandler("two"), proseHandler("three"), proseHandler("four"), proseHandler("five"),
		proseHandler("six"), proseHandler("seven"),
	)
	a := e.build()
	if a.exit == 0 {
		t.Fatalf("the Build must stop\n%s", a.shown())
	}
	out := a.errs.String()
	for _, want := range []string{"sent the red list again", "starting a fresh conversation"} {
		if !strings.Contains(out, want) {
			t.Fatalf("progress lacks %q:\n%s", want, out)
		}
	}
	raw := ""
	for _, r := range e.prov.rawRequests() {
		raw += string(r) + "\n"
	}
	for _, want := range []string{"Next open item:", "Diff so far", "Still red"} {
		if !strings.Contains(raw, want) {
			t.Fatalf("no request carried %q", want)
		}
	}
	contains(t, "stop", a.shown(), "goal unchanged")
}

// stuck is the honest exit: it names the reason and what it concerns, records the diff, and the
// Build stops without calling the work failed.
func TestStuckIsAnHonestExitWithTheReasonAndTheDiff(t *testing.T) {
	t.Setenv("KOGEN_GOAL_LOOP", "on")
	e := newEnv(t)
	e.prov.then(
		e.prov.calls("write_file", map[string]any{"path": "app.txt", "content": "red\n"}),
		e.prov.calls("stuck", map[string]any{"reason": "the scenario contradicts the fixture", "concerns": []string{"First"}}),
	)
	a := e.build()
	if a.exit == 0 {
		t.Fatalf("the Build must stop\n%s", a.shown())
	}
	contains(t, "stop", a.shown(), "build_stuck")
	contains(t, "stop", a.shown(), "the scenario contradicts the fixture")
	diff, err := os.ReadFile(filepath.Join(e.runPath(e.onlyRun(), "stuck.diff")))
	if err != nil || !strings.Contains(string(diff), "+red") {
		t.Fatalf("stuck.diff = %q, %v", diff, err)
	}
}

func TestNextEffort(t *testing.T) {
	for _, c := range []struct{ prov, in, want string }{
		{"chatgpt", "medium", "high"}, {"chatgpt", "xhigh", ""}, {"anthropic", "high", "max"}, {"chatgpt", "odd", ""},
	} {
		if got := nextEffort(c.prov, c.in); got != c.want {
			t.Errorf("nextEffort(%s,%s) = %q, want %q", c.prov, c.in, got, c.want)
		}
	}
}
