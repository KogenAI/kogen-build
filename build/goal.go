package build

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-executor/core"
	"github.com/KogenAI/kogen-executor/executor"
	"github.com/KogenAI/kogen-loop/loop"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-loop/tools"
)

// The Build is a goal loop. The goal is the Intent's acceptance scenarios: after every model turn
// Kogen runs them (never a model call) and sends back everything still red with the count
// remaining. A text-only turn, or a finish call, claims nothing: only a met goal lets it end the
// round, and then Verification runs every configured check and review follows, as before. A red
// check goes back through the same loop.
//
// The Build stops for the goal only when the tree and the red list stay unchanged after Kogen
// tried, in order: the full list again with the next open item named, a fresh conversation
// (Intent, diff so far, red list, none of the old messages), and one fresh conversation at the
// next stronger effort. The builder's own honest exit is the stuck tool.

// goalState is the evidence of one Build invocation. Like noEditWatch it is not saved: a
// resumed Build starts a fresh conversation and a fresh ladder.
type goalState struct {
	// tree and list are the latest goal evaluation: the candidate tree it ran on and its red list.
	tree string
	list []string
	text string // the full message that went with list
	has  bool
	// sent is the tree and red list the last answer to a claim carried, rung the number of
	// answers in a row that carried the same one.
	sent string
	rung int
	// effort is the effort of the builder's fresh conversations once one was raised.
	effort string
}

// freshConversation is the request of the goal ladder (rung 2 and 3) for a new conversation.
type freshConversation struct {
	stronger bool
	red      string
}

func (f *freshConversation) Error() string { return "fresh builder conversation requested" }

// goalActive is whether (KOGEN_GOAL_LOOP=off is the rollback lever, and what the older tests set) the Build has a goal for the whole Intent: the project runs acceptance
// and no scoped stage gate is in charge.
func (b *Attempt) goalActive() bool {
	if b.Config == nil || b.Config.Acceptance == nil || b.ext != nil || os.Getenv("KOGEN_GOAL_LOOP") == "off" {
		return false
	}
	return b.StageProgress == nil || b.StageProgress.Phase != phaseStage
}

// runGoal is the quick pass: the setup commands and the acceptance scenarios on the current
// candidate, none of the project's checks. It returns what is still unmet, empty when reached.
func (b *Attempt) runGoal(ctx context.Context) (list []string, text string, err error) {
	b.Pass++
	if err := b.Track(); err != nil {
		return nil, "", err
	}
	in := b.verifyInput(b.Pass)
	cfg := *b.Config
	cfg.Checks = nil
	in.Config = &cfg
	pass, err := b.verifyProgress(ctx, in)
	if err != nil {
		return nil, "", err
	}
	if err := b.Track(); err != nil {
		return nil, "", err
	}
	if pass.Green || !pass.Clean || len(pass.Moved) != 0 {
		// Nothing to answer, or the tree moved under the pass: the whole verification decides.
		return nil, "", nil
	}
	list = missingAcceptanceItems(pass)
	if len(list) == 0 {
		list = slices.Clone(pass.Failing)
	}
	if len(list) == 0 {
		list = []string{"verification is not green"}
	}
	b.Run.Event(map[string]any{"event": "goal_pass", "pass": pass.N, "tree": pass.Tree, "unmet": core.NonNil(list)})
	return list, loop.GoalMessage(list) + "\n\n" + tools.Cut(b.PassFeedback(pass, "finish")), nil
}

// ladder counts the answers in a row that carried the same tree and red list and returns the
// rung: 0 new, 1 again with the next open item, 2 fresh conversation, 3 fresh at a stronger
// effort, 4 stop.
func (g *goalState) ladder(key string) int {
	if key != g.sent {
		g.sent, g.rung = key, 0
		return 0
	}
	g.rung++
	return g.rung
}

// goalTurn is loop.Hooks.Goal for the builder.
func (b *Attempt) goalTurn(ctx context.Context, turn loop.GoalTurn) (loop.Goal, error) {
	if !b.goalActive() {
		return loop.Goal{Quiet: true}, nil
	}
	g := &b.goal
	tree, err := snapshotTree(b.checkRepo(), b.Start, b.Excluded)
	if err != nil {
		return loop.Goal{}, err
	}
	ref := g.tree
	if !g.has {
		ref = b.noEdit.roundStart
	}
	if !turn.Claim && tree == ref {
		return loop.Goal{Quiet: true}, nil // a turn that did not touch the tree cannot move the goal
	}
	if !g.has || tree != g.tree {
		list, text, err := b.runGoal(ctx)
		if err != nil {
			return loop.Goal{}, err
		}
		g.tree, g.list, g.text, g.has = tree, list, text, true
	}
	if len(g.list) == 0 {
		g.sent, g.rung = "", 0
		return loop.Goal{}, nil
	}
	if !turn.Claim {
		if key := g.tree + "\x00" + strings.Join(g.list, "\x00"); key != g.sent {
			g.sent, g.rung = key, 0
			return loop.Goal{Unmet: g.list, Message: g.text}, nil
		}
		return loop.Goal{Unmet: g.list, Quiet: true}, nil
	}
	msg, err := b.goalRung(g.ladder(g.tree+"\x00"+strings.Join(g.list, "\x00")), g.list, g.text)
	return loop.Goal{Unmet: g.list, Message: msg}, err
}

// goalRung is the answer at the ladder's rung to a claim that left tree and red list unchanged.
func (b *Attempt) goalRung(rung int, list []string, text string) (string, error) {
	switch rung {
	case 0:
		return text, nil
	case 1:
		b.s.Progress("kogen: goal unchanged; sent the red list again")
		return text + "\n\nNothing changed since the last list. Next open item: " + list[0] + ". Work on it now with an edit or a command.", nil
	case 2, 3:
		stronger := rung == 3
		b.s.Progress("kogen: goal unchanged; starting a fresh conversation")
		return "", &freshConversation{stronger: stronger, red: text}
	}
	e := sys.Fail("candidate", "no_progress", "goal unchanged: the tree and the red list stayed the same after the full list again, a fresh conversation and a fresh conversation at the next stronger effort; edits are left in place", 1)
	e.Lines = []string{"unmet: " + strings.Join(list, "; ")}
	return "", e
}

// nextEffort is the effort above the current one in the provider's known list ("" when it is the
// strongest or unknown).
func nextEffort(prov, effort string) string {
	efforts := []string{"low", "medium", "high", "xhigh"}
	if info, ok := provider.Lookup(prov); ok && len(info.Efforts) > 0 {
		efforts = info.Efforts
	}
	if i := slices.Index(efforts, effort); i >= 0 && i+1 < len(efforts) {
		return efforts[i+1]
	}
	return ""
}

// diffSoFar is the candidate's diff against the commit the Build started from, bounded.
func (b *Attempt) diffSoFar() string {
	tree, err := snapshotTree(b.checkRepo(), b.Start, b.Excluded)
	if err != nil {
		return "(diff unavailable: " + err.Error() + ")"
	}
	diff, err := b.repo.OK("diff", "--no-color", b.Start, tree)
	if err != nil {
		return "(diff unavailable: " + err.Error() + ")"
	}
	const limit = 48 << 10
	if len(diff) > limit {
		stat, _ := b.repo.OK("diff", "--no-color", "--stat", b.Start, tree)
		diff = diff[:limit] + "\n... diff cut; the files are in the working tree. Changed files:\n" + stat
	}
	return diff
}

// freshSession opens a new conversation: the brief (Intent, acceptance, rules), the diff so far
// and the red list, none of the old messages. stronger raises the effort of this and every later
// builder request by one step.
func (b *Attempt) freshSession(ctx context.Context, red string, stronger bool) (executor.Session, error) {
	if stronger {
		role := b.Config.Models["build"]
		if next := nextEffort(role.Provider, b.builderRole().Effort); next != "" {
			b.goal.effort = next
		}
	}
	brief, err := b.brief()
	if err != nil {
		return nil, err
	}
	brief.Dynamic += "\n# Fresh conversation\n\nThis is a fresh conversation. The candidate files hold the work so far; their diff against the base commit is below. " +
		"What is still red follows the diff. Kogen checks the acceptance scenarios after every turn of yours and sends the list again until none is left.\n\n" +
		"## Diff so far\n\n```diff\n" + b.diffSoFar() + "\n```\n\n## Still red\n\n" + red + "\n"
	b.s.Progress("kogen: fresh conversation with the diff and the red list")
	return b.startBuilder(ctx, brief)
}

// builderRole is the build role with the effort the goal ladder raised, if it did.
func (b *Attempt) builderRole() project.Role {
	role := b.Config.Models["build"]
	if b.goal.effort != "" {
		role.Effort = b.goal.effort
	}
	return role
}

// stopStuck is the builder's honest exit. It does not fail the item: the reason, what it
// concerns and the diff so far are recorded in the run, and the item returns to Shape.
func (b *Attempt) stopStuck(call tools.Call) error {
	args := call.Args()
	reason, _ := args["reason"].(string)
	var concerns []string
	if list, ok := args["concerns"].([]any); ok {
		for _, c := range list {
			if s, ok := c.(string); ok {
				concerns = append(concerns, s)
			}
		}
	}
	diffPath := filepath.Join(b.Run.Dir, "stuck.diff")
	_ = os.WriteFile(diffPath, []byte(b.diffSoFar()), 0o600)
	b.Run.Event(map[string]any{"event": "builder_stuck", "reason": reason, "concerns": core.NonNil(concerns), "diff": diffPath})
	e := sys.Fail("candidate", "build_stuck", "the builder reported it is stuck; the item returns to Shape with the reason and the diff so far: "+reason, 1)
	e.Lines = []string{"reason: " + reason, "concerns: " + strings.Join(concerns, ", "), "diff: " + diffPath}
	return e
}

// asFresh reports whether err asks for a fresh conversation.
func asFresh(err error) (*freshConversation, bool) {
	var f *freshConversation
	return f, errors.As(err, &f)
}

// resumeFresh opens the conversation of a resumed Build: a fresh one with the diff and the red
// list, never the old messages. red is the feedback of the verification that just ran ("" runs
// the goal now).
func (b *Attempt) resumeFresh(ctx context.Context, red string) (executor.Session, error) {
	if red == "" {
		if b.goalActive() {
			_, text, err := b.runGoal(ctx)
			if err != nil {
				return nil, err
			}
			red = text
		}
		if red == "" {
			red = "(nothing is red in the acceptance scenarios; finish the Intent so the full checks can run)"
		}
	}
	return b.freshSession(ctx, red, false)
}
