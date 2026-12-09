package build

import (
	"context"
	"encoding/json"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// applicabilityPolicyJSON is the fixture policy: cli and backend map their own folders, the
// third check is always required.
const applicabilityPolicyJSON = `{"cli":{"prefixes":["cli"]},"backend":{"prefixes":["backend"]},"always":{"always_required":true}}` + "\n"

func TestCheckApplicabilitySelection(t *testing.T) {
	t.Parallel()
	checks := []project.Check{{Name: "cli", Run: "cli"}, {Name: "backend", Run: "backend"}, {Name: "always", Run: "always"}}
	policy := map[string]applicabilityRule{
		"cli":     {Prefixes: []string{"cli"}},
		"backend": {Prefixes: []string{"backend", "cli/sub"}},
		"always":  {AlwaysRequired: true},
	}
	all := []string{"cli", "backend", "always"}
	for _, c := range []struct {
		what     string
		policy   map[string]applicabilityRule
		changed  []string
		required []string
		skipped  []string
		unmapped []string
	}{
		{"no policy requires every check in configured order", nil, []string{"cli/entry.go", "zzz"}, all, []string{}, []string{}},
		{"no policy with an empty diff", nil, []string{}, all, []string{}, []string{}},
		{"an isolated change runs its mapped checks and the always-required one", policy, []string{"cli/entry.go"}, []string{"cli", "always"}, []string{"backend"}, []string{}},
		{"a prefix matches the path itself", policy, []string{"backend"}, []string{"backend", "always"}, []string{"cli"}, []string{}},
		{"a sibling sharing the lexical prefix is unmapped and restores the full suite", policy, []string{"cli-extra/flag.go"}, all, []string{}, []string{"cli-extra/flag.go"}},
		{"the match is case-sensitive", policy, []string{"CLI/entry.go"}, all, []string{}, []string{"CLI/entry.go"}},
		{"overlapping prefixes require both checks", policy, []string{"cli/sub/x.go"}, all, []string{}, []string{}},
		{"any unmapped path restores the full suite and the unmapped paths are sorted", policy, []string{"cli/entry.go", "cli-extra/flag.go", "aaa"}, all, []string{}, []string{"aaa", "cli-extra/flag.go"}},
		{"an empty diff adds no path requirements", policy, []string{}, []string{"always"}, []string{"cli", "backend"}, []string{}},
		{"an always-required rule may supply an empty prefix array", map[string]applicabilityRule{
			"cli": {Prefixes: []string{"cli"}}, "backend": {Prefixes: []string{"backend"}}, "always": {AlwaysRequired: true, Prefixes: []string{}},
		}, []string{"backend/api.go"}, []string{"backend", "always"}, []string{"cli"}, []string{}},
	} {
		sel := selectApplicableChecks(checks, c.policy, c.changed)
		required := make([]string, 0, len(sel.required))
		for _, i := range sel.required {
			required = append(required, checks[i].Name)
		}
		eq(t, c.what+": required", required, c.required)
		eq(t, c.what+": skipped", sel.skipped, c.skipped)
		eq(t, c.what+": unmapped", sel.unmapped, c.unmapped)
	}
}

// applicabilityFixture is a fresh approved Git repository with the cli/backend/always checks
// of the acceptance driver: each check appends its name to a trace outside the candidate.
type applicabilityFixture struct {
	root       string
	env        []string
	trace      string
	cfg        *project.Config
	intent     *project.Intent
	intentText string
	state      State
	repo       *git.Repo
}

func applicabilityCheck(name string) project.Check {
	return project.Check{Name: name, Run: "echo " + name + ` >> "$CHECK_TRACE"`}
}

func newApplicabilityFixture(t *testing.T, policy string, protect bool) *applicabilityFixture {
	t.Helper()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	root := physical(t, t.TempDir())
	aux := physical(t, t.TempDir())
	trace := filepath.Join(aux, "executed")
	writeFile(t, trace, "", 0600)
	env := isolatedEnv("HOME="+aux, "CHECK_TRACE="+trace, "LC_ALL=C")
	g := func(args ...string) string {
		t.Helper()
		cmd := exec.Command("git", args...)
		cmd.Dir, cmd.Env = root, env
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
		return strings.TrimSpace(string(out))
	}
	put := func(rel, value string) { writeFile(t, filepath.Join(root, rel), value, 0644) }
	g("init", "-q", "--initial-branch=main")
	g("config", "user.name", "Local Fixture")
	g("config", "user.email", "fixture@example.invalid")
	g("config", "core.hooksPath", aux)
	put(".gitignore", ".kogen/local/\n")
	put("cli/entry.go", "before\n")
	put("backend/api.go", "before\n")
	put("cli-extra/flag.go", "before\n")
	cfg := &project.Config{Acceptance: &project.Acceptance{Run: shellQuote(sharedAccept), StepsDir: "features/steps"}}
	for _, name := range []string{"cli", "backend", "always"} {
		cfg.Checks = append(cfg.Checks, applicabilityCheck(name))
	}
	if protect {
		cfg.Protect = []string{checkApplicabilityPath}
	}
	if policy != "" {
		put(checkApplicabilityPath, policy)
	}
	put(project.ConfigPath, project.RenderConfig(cfg))
	intentText := "# Verify candidate checks\n\nSlug: fixture\nModel: not applicable — no model\n\nAcceptance:\n- " + project.FeaturePath(testSlug) + "\n"
	put(project.IntentMDPath(testSlug), intentText)
	put(project.FeaturePath(testSlug), testFeature)
	put("app.txt", "baseline\n")
	g("add", ".")
	g("-c", "commit.gpgsign=false", "commit", "-qm", "approved baseline")
	base := g("rev-parse", "HEAD")
	cfg, err := project.LoadConfig(root)
	must(err)
	intent, err := project.LoadIntent(root, testSlug)
	must(err)
	baseline, err := project.Baseline(root, testSlug, cfg)
	must(err)
	must(project.WriteApproval(root, project.Approval{Slug: testSlug, Base: base, SHA256: project.Hash(root, baseline), Approver: "Local Fixture <fixture@example.invalid>", ApprovedAt: "2026-10-22T00:00:00Z"}))
	digests := map[string]string{}
	for _, rel := range baseline {
		digests[rel] = fileDigest(root, rel)
	}
	return &applicabilityFixture{
		root: root, env: env, trace: trace, cfg: cfg, intent: intent, intentText: intentText,
		state: State{Root: root, Slug: testSlug, Start: base, StartTree: g("rev-parse", "HEAD^{tree}"), Config: cfg,
			Baseline: baseline, BaselineDigests: digests, Excluded: []string{}},
		repo: git.New(root, env),
	}
}

// attempt is a native Attempt ready for Verify, with its own fresh run.
func (f *applicabilityFixture) attempt(t *testing.T) *Attempt {
	t.Helper()
	run, err := StartRun(f.root)
	if err != nil {
		t.Fatal(err)
	}
	facts, err := startFacts(f.root, testSlug, run, f.cfg, "", "")
	if err != nil {
		t.Fatal(err)
	}
	st := f.state
	st.Run = run
	return &Attempt{State: st, s: sys.NewWith(f.env, f.root), facts: facts, repo: f.repo, intent: f.intent, model: f.intent.Model}
}

// change edits a candidate file and returns the exact candidate tree from Git.
func (f *applicabilityFixture) change(t *testing.T, rel string) string {
	t.Helper()
	writeFile(t, filepath.Join(f.root, rel), "candidate\n", 0644)
	tree, err := f.repo.Tree(f.state.Start, nil)
	if err != nil {
		t.Fatal(err)
	}
	return tree
}

func (f *applicabilityFixture) executions(t *testing.T) []string {
	t.Helper()
	b, err := os.ReadFile(f.trace)
	if err != nil {
		t.Fatal(err)
	}
	return strings.Fields(string(b))
}

// plans are the check_plan events of a run log, without their timestamps.
func (f *applicabilityFixture) plans(t *testing.T, run *Run) []map[string]any {
	t.Helper()
	b, err := os.ReadFile(run.LogPath)
	if err != nil {
		t.Fatal(err)
	}
	var events []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		var m map[string]any
		if err := json.Unmarshal([]byte(line), &m); err != nil {
			t.Fatalf("log line %q: %v", line, err)
		}
		events = append(events, m)
	}
	return eventsNamed(events, "check_plan")
}

// checkpointState is the fixture's state as a structurally valid checkpoint state.
func (f *applicabilityFixture) checkpointState(t *testing.T) (*State, *Checkpoint) {
	t.Helper()
	run, err := StartRun(f.root)
	if err != nil {
		t.Fatal(err)
	}
	st := f.state
	st.Run = run
	st.IntentText = f.intentText
	st.GitIndex = "index"
	st.Phase = "building"
	st.ApprovalBytes = encodeBase64([]byte("approval"))
	st.WorkingContext = map[string]*OwnerContext{}
	st.PromptCache = map[string]provider.CacheState{}
	st.Round, st.Pass, st.Review = 1, 1, 1
	st.Continuation = Continuation{Stage: StageBuilder, Input: []any{}}
	doc := &Checkpoint{Version: 4, Identity: "identity", Candidate: "tree", Index: encodeBase64([]byte("index")), Approval: st.ApprovalBytes}
	return &st, doc
}

// applicabilityPass is a green pass record on tree whose acceptance matches the fixture
// feature, with exactly the given check results.
func applicabilityPass(t *testing.T, tree string, checks ...verify.CommandResult) verify.Pass {
	t.Helper()
	expected, err := project.ParseGherkin(testFeature)
	if err != nil {
		t.Fatal(err)
	}
	scenarios := make([]verify.ScenarioResult, len(expected))
	for i, e := range expected {
		scenarios[i] = verify.ScenarioResult{Line: e.Line, Name: e.Name, Status: "passed"}
	}
	return verify.Pass{N: 1, Clean: true, Green: true, Tree: tree,
		Setup:      []verify.CommandResult{},
		Acceptance: &verify.Acceptance{Status: 0, Passed: len(expected), Scenarios: scenarios},
		Model:      verify.ModelNone, Checks: checks, NotRun: []string{}, Moved: []string{}, Failing: []string{}}
}

func applicabilityResult(name string) verify.CommandResult {
	c := applicabilityCheck(name)
	return verify.CommandResult{Name: c.Name, Command: c.Run}
}

func TestCheckApplicabilityPolicyCustody(t *testing.T) {
	t.Parallel()
	checks := []project.Check{{Name: "cli"}, {Name: "backend"}, {Name: "always"}}
	const rest = `"backend":{"prefixes":["backend"]},"always":{"always_required":true}}`
	for _, bad := range []string{
		`{broken`,
		`[]`,
		`{"cli":{"prefixes":["cli"]},"backend":{"prefixes":["backend"]}}`,
		`{"cli":{"prefixes":["cli"]},"backend":{"prefixes":["backend"]},"always":{"always_required":true},"extra":{"always_required":true}}`,
		`{"cli":{"prefixes":["cli"]},"cli":{"prefixes":["x"]},` + rest,
		`{"cli":{"prefixes":["cli/"]},` + rest,
		`{"cli":{"prefixes":["."]},` + rest,
		`{"cli":{"prefixes":["cli\u0000x"]},` + rest,
		`{"cli":{"prefixes":null,"always_required":true},` + rest,
		`{"cli":{"prefixes":["cli"],"always_required":null},` + rest,
		`{"cli":{"prefixes":["/cli"]},` + rest,
		`{"cli":{"prefixes":["../cli"]},` + rest,
		`{"cli":{"prefixes":["cli//x"]},` + rest,
		`{"cli":{"prefixes":["./cli"]},` + rest,
		`{"cli":{},` + rest,
		`{"cli":{"prefixes":[],"always_required":false},` + rest,
		`{"cli":{"prefixes":["cli"],"unknown":1},` + rest,
		`{"cli":{"prefixes":"cli"},` + rest,
	} {
		if _, err := parseApplicabilityPolicy(bad, checks); err == nil {
			t.Errorf("malformed policy accepted: %s", bad)
		}
	}
	if _, err := parseApplicabilityPolicy(applicabilityPolicyJSON, checks); err != nil {
		t.Fatalf("valid policy refused: %v", err)
	}

	// refused verifies that the pass fails naming the policy, with no execution and no plan.
	refused := func(t *testing.T, f *applicabilityFixture, mutate func(*Attempt)) {
		t.Helper()
		a := f.attempt(t)
		if mutate != nil {
			mutate(a)
		}
		_, err := a.Verify(context.Background())
		if err == nil || !strings.Contains(err.Error(), checkApplicabilityPath) {
			t.Fatalf("verification must fail naming %s, got %v", checkApplicabilityPath, err)
		}
		eq(t, "no check executed", f.executions(t), []string{})
		eq(t, "no plan recorded", len(f.plans(t, a.Run)), 0)
	}
	t.Run("a missing opted-in policy is a verification error", func(t *testing.T) {
		t.Parallel()
		refused(t, newApplicabilityFixture(t, "", true), nil)
	})
	t.Run("a malformed opted-in policy is a verification error", func(t *testing.T) {
		t.Parallel()
		refused(t, newApplicabilityFixture(t, "{broken", true), nil)
	})
	t.Run("an opted-in policy outside the approval baseline is a verification error", func(t *testing.T) {
		t.Parallel()
		refused(t, newApplicabilityFixture(t, applicabilityPolicyJSON, true), func(a *Attempt) {
			a.Baseline = slices.DeleteFunc(slices.Clone(a.Baseline), func(p string) bool { return p == checkApplicabilityPath })
		})
	})
	t.Run("base bytes that do not match the saved digest are a verification error", func(t *testing.T) {
		t.Parallel()
		refused(t, newApplicabilityFixture(t, applicabilityPolicyJSON, true), func(a *Attempt) {
			a.BaselineDigests = maps.Clone(a.BaselineDigests)
			a.BaselineDigests[checkApplicabilityPath] = strings.Repeat("0", 64)
		})
	})
	t.Run("an opted-in policy missing from the approved base is a verification error", func(t *testing.T) {
		t.Parallel()
		f := newApplicabilityFixture(t, "", true)
		writeFile(t, filepath.Join(f.root, checkApplicabilityPath), applicabilityPolicyJSON, 0644)
		refused(t, f, func(a *Attempt) {
			a.Baseline = append(slices.Clone(a.Baseline), checkApplicabilityPath)
			a.BaselineDigests[checkApplicabilityPath] = fileDigest(a.Root, checkApplicabilityPath)
		})
	})
	t.Run("a failed Git comparison yields no narrowed plan", func(t *testing.T) {
		t.Parallel()
		f := newApplicabilityFixture(t, applicabilityPolicyJSON, true)
		a := f.attempt(t)
		a.Start = strings.Repeat("1", 40)
		if _, err := a.Verify(context.Background()); err == nil {
			t.Fatal("a broken base comparison passed")
		}
		eq(t, "no check executed", f.executions(t), []string{})
		// The candidate snapshot can refuse the invalid base before a log is created.
		if _, err := os.Stat(a.Run.LogPath); err == nil {
			eq(t, "no plan recorded", len(f.plans(t, a.Run)), 0)
		} else if !os.IsNotExist(err) {
			t.Fatal(err)
		}
	})
	t.Run("a file without the exact opt-in is inert", func(t *testing.T) {
		t.Parallel()
		f := newApplicabilityFixture(t, applicabilityPolicyJSON, false)
		tree := f.change(t, "cli/entry.go")
		a := f.attempt(t)
		pass, err := a.Verify(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		eq(t, "executions", f.executions(t), []string{"cli", "backend", "always"})
		eq(t, "green", pass.Green, true)
		eq(t, "complete", stateComplete(&a.State, &pass, a.model), true)
		plans := f.plans(t, a.Run)
		eq(t, "one plan", len(plans), 1)
		eq(t, "plan required", plans[0]["required"], any([]any{"cli", "backend", "always"}))
		eq(t, "plan skipped", plans[0]["skipped"], any([]any{}))
		eq(t, "plan unmapped", plans[0]["unmapped_paths"], any([]any{}))
		eq(t, "plan tree", plans[0]["tree"], any(tree))
	})
	t.Run("baseline membership without exact protect entry is inert", func(t *testing.T) {
		f := newApplicabilityFixture(t, applicabilityPolicyJSON, false)
		f.state.Baseline = append(f.state.Baseline, checkApplicabilityPath)
		f.state.BaselineDigests[checkApplicabilityPath] = fileDigest(f.root, checkApplicabilityPath)
		f.change(t, "cli/entry.go")
		a := f.attempt(t)
		pass, err := a.Verify(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		eq(t, "executions", f.executions(t), []string{"cli", "backend", "always"})
		eq(t, "complete", stateComplete(&a.State, &pass, a.model), true)
	})
	t.Run("a valid policy narrows the pass, records the plan and reuses only required checks", func(t *testing.T) {
		t.Parallel()
		f := newApplicabilityFixture(t, applicabilityPolicyJSON, true)
		tree := f.change(t, "cli/entry.go")
		a := f.attempt(t)
		pass, err := a.Verify(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		eq(t, "executions", f.executions(t), []string{"cli", "always"})
		eq(t, "green", pass.Green, true)
		eq(t, "pass tree", pass.Tree, tree)
		eq(t, "not run", pass.NotRun, []string{})
		var names []string
		for _, r := range pass.Checks {
			names = append(names, r.Name)
		}
		eq(t, "recorded results", names, []string{"cli", "always"})
		for _, r := range a.CheckResults {
			if r.Name == "backend" {
				t.Fatal("a policy skip earned a ledger entry")
			}
		}
		eq(t, "complete", stateComplete(&a.State, &pass, a.model), true)
		plans := f.plans(t, a.Run)
		eq(t, "one plan", len(plans), 1)
		eq(t, "plan pass", plans[0]["pass"], any(float64(1)))
		eq(t, "plan base", plans[0]["base"], any(a.Start))
		eq(t, "plan tree", plans[0]["tree"], any(tree))
		eq(t, "plan required", plans[0]["required"], any([]any{"cli", "always"}))
		eq(t, "plan skipped", plans[0]["skipped"], any([]any{map[string]any{"name": "backend", "reason": noChangedPathMatches}}))
		eq(t, "plan unmapped", plans[0]["unmapped_paths"], any([]any{}))
		// A second pass on the same tree reuses the required checks without executing again.
		pass2, err := a.Verify(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		eq(t, "reuse executions", f.executions(t), []string{"cli", "always"})
		eq(t, "reuse green", pass2.Green, true)
		eq(t, "reuse complete", stateComplete(&a.State, &pass2, a.model), true)
		plans = f.plans(t, a.Run)
		eq(t, "two plans", len(plans), 2)
		eq(t, "second plan required", plans[1]["required"], any([]any{"cli", "always"}))
		eq(t, "second plan skipped", plans[1]["skipped"], any([]any{map[string]any{"name": "backend", "reason": noChangedPathMatches}}))
	})
}

// f0digests copies the attempt's recorded baseline digests.
func f0digests(a *Attempt) map[string]string {
	out := map[string]string{}
	for k, v := range a.BaselineDigests {
		out[k] = v
	}
	return out
}
