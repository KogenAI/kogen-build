package build

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// Replay of an enrolled Intent (project.ReplaySpecPath): every verification pass emits a named
// Quint witness for each declared obligation, runs the obligation's configured check with the path
// appended, and requires the observed stdout to equal the witness's final expectText plus a
// newline. The evidence is retained under .kogen/local, outside the candidate; its manifest digest
// is part of the checkpoint, so a commit lands only on evidence that is intact for the saved tree.

// replayEvidenceDir is the retained evidence directory, relative to the checkout.
func (b *Attempt) replayEvidenceDir() string {
	return filepath.ToSlash(filepath.Join(".kogen/local/replay", b.Slug))
}

// replayEnrolled reports whether the Intent carries the companion replay document.
func (b *Attempt) replayEnrolled() bool {
	_, err := os.Lstat(filepath.Join(b.Root, filepath.FromSlash(project.ReplaySpecPath(b.Slug))))
	return err == nil
}

func (b *Attempt) clearReplayEvidence() {
	if b.ReplayManifest != "" || b.ReplayEvidence != "" {
		os.RemoveAll(filepath.Join(b.Root, filepath.FromSlash(b.replayEvidenceDir())))
	}
	b.ReplayManifest, b.ReplayEvidence = "", ""
}

// replayEnv is the session environment with the Kogen tools, as the verification commands get it.
func (b *Attempt) replayEnv() []string {
	env := append([]string{}, b.s.Env...)
	for k, v := range map[string]string{"KOGEN_NODE": b.deps.Tools.Node, "KOGEN_QUINT": b.deps.Tools.Quint, "KOGEN_CUCUMBER": b.deps.Tools.Cucumber} {
		if v != "" {
			env = append(env, k+"="+v)
		}
	}
	return env
}

type replayRun struct {
	status         int
	stdout, stderr string
}

func (b *Attempt) replayExec(ctx context.Context, name string, args ...string) (replayRun, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir = b.Root
	cmd.Env = b.replayEnv()
	cmd.WaitDelay = 5 * time.Second
	var out, errOut bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errOut
	err := cmd.Run()
	r := replayRun{stdout: out.String(), stderr: errOut.String()}
	if err != nil {
		if ctx.Err() != nil {
			if ie := b.s.Err(); ie != nil {
				return r, ie
			}
			return r, ctx.Err()
		}
		ee, ok := err.(*exec.ExitError)
		if !ok {
			return r, err
		}
		r.status = ee.ExitCode()
		if r.status == 0 {
			r.status = 1
		}
	}
	return r, nil
}

// replayTool is the identity of the Quint and Node that produce and recheck the evidence.
func (b *Attempt) replayTool(ctx context.Context) (project.ReplayTool, error) {
	t := b.deps.Tools
	if t.Node == "" || t.Quint == "" {
		return project.ReplayTool{}, fmt.Errorf("the Node and Quint tools are not available")
	}
	quint, err := os.ReadFile(t.Quint)
	if err != nil {
		return project.ReplayTool{}, err
	}
	sum := sha256.Sum256(quint)
	version, err := b.replayExec(ctx, t.Node, t.Quint, "--version")
	if err != nil {
		return project.ReplayTool{}, err
	}
	runtime, err := b.replayExec(ctx, t.Node, "--version")
	if err != nil {
		return project.ReplayTool{}, err
	}
	return project.ReplayTool{Name: "quint", Version: strings.TrimSpace(version.stdout), Executable: hex.EncodeToString(sum[:]), Runtime: strings.TrimSpace(runtime.stdout)}, nil
}

// replayFailure records one failing item of the pass: it names the path and the check.
func replayFailure(pass *verify.Pass, name, command, output string) {
	pass.Green = false
	pass.Failing = append(pass.Failing, name)
	pass.Checks = append(pass.Checks, verify.CommandResult{Name: name, Command: command, Status: 1, Output: output})
}

func replayRefusalItem(ref *project.ReplayRefusal) (name, output string) {
	name = "replay " + ref.Subject
	if len(ref.Details) > 0 {
		name += " (" + strings.Join(ref.Details, ", ") + ")"
	}
	return name, ref.Error()
}

// replay runs the replay obligations on the pass's exact candidate and adds any failure to the pass.
// The pass is otherwise left as the verification produced it.
func (b *Attempt) replay(ctx context.Context, pass *verify.Pass) error {
	if !b.replayEnrolled() {
		b.clearReplayEvidence()
		return nil
	}
	if !pass.Clean || pass.Tree == "" {
		return nil
	}
	b.clearReplayEvidence()
	failed := false
	fail := func(ref *project.ReplayRefusal) {
		failed = true
		name, out := replayRefusalItem(ref)
		replayFailure(pass, name, "replay "+b.Slug, out)
	}
	res, ref := project.ResolveReplay(b.Root, b.Slug, b.Config)
	if ref != nil {
		fail(ref)
		return nil
	}
	m := b.intent.Model
	if m == nil || m.None {
		fail(&project.ReplayRefusal{Subject: "Intent", Reason: "an enrolled Intent declares a model"})
		return nil
	}
	tool, err := b.replayTool(ctx)
	if err != nil {
		if ie := b.s.Err(); ie != nil {
			return ie
		}
		fail(&project.ReplayRefusal{Subject: "evidence", Reason: "tool identity: " + err.Error()})
		return nil
	}
	sources, err := project.ReplaySourceDigests(b.Root, res)
	if err != nil {
		fail(&project.ReplayRefusal{Subject: "Intent", Reason: err.Error()})
		return nil
	}
	model, err := json.Marshal(map[string]any{"model": pass.Model, "maintained_models": pass.MaintainedModels})
	if err != nil {
		return err
	}
	modelStatus := 0
	if pass.Model.Failed() {
		modelStatus = 1
	}
	owner := b.Slug
	if name, ok := b.owner(); ok {
		owner = name
	}
	artifacts := map[string][]byte{"model.log": model}
	ev := &project.ReplayEvidence{
		Version: project.ReplayVersion, Owner: owner, Slug: b.Slug, IntentSHA256: res.Hash, CandidateTree: pass.Tree,
		Checks: replayChecks(res.Checks), Sources: sources, Tool: tool,
		Model:     project.ReplayModel{Path: m.Path, Invariants: m.Invariants, Seed: m.Seed, Samples: m.Samples, Steps: m.Steps, Status: modelStatus, Log: replayRef("model.log", model)},
		Witnesses: []project.ReplayWitness{}, Replays: []project.ReplayRecord{},
	}
	tmp, err := os.MkdirTemp("", "kogen-replay-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	spec := res.Spec
	for _, ob := range spec.Obligations {
		itf := filepath.Join(tmp, ob.Path+".itf.json")
		args := []string{b.deps.Tools.Quint, "test", m.Path, "--backend", "typescript", "--match", "^" + regexpQuote(ob.Path) + "$", "--out-itf", filepath.Join(tmp, "{test}.itf.json")}
		if m.Seed != "" {
			args = append(args, "--seed", m.Seed)
		}
		r, err := b.replayExec(ctx, b.deps.Tools.Node, args...)
		if err != nil {
			if ie := b.s.Err(); ie != nil {
				return ie
			}
			return err
		}
		if r.status != 0 {
			fail(&project.ReplayRefusal{Subject: ob.Path, Details: []string{ob.Check}, Reason: fmt.Sprintf("the Quint test failed (status %d)\n%s", r.status, verify.Diagnostic(r.stdout+r.stderr))})
			continue
		}
		trace, err := os.ReadFile(itf)
		if err != nil {
			continue // no test of that name: WitnessCoverage names the path below
		}
		expect, err := replayExpect(trace)
		if err != nil {
			fail(&project.ReplayRefusal{Subject: ob.Path, Details: []string{ob.Check}, Reason: "the witness trace has no final expectText: " + err.Error()})
			continue
		}
		name := "witness-" + ob.Path + ".itf.json"
		artifacts[name] = trace
		ev.Witnesses = append(ev.Witnesses, project.ReplayWitness{Path: ob.Path, Check: ob.Check, Trace: replayRef(name, trace), Expect: expect})
	}
	if failed {
		return nil
	}
	if ref := project.WitnessCoverage(ev, spec); ref != nil {
		fail(ref)
		return nil
	}
	for _, ob := range spec.Obligations {
		var command string
		for _, c := range res.Checks {
			if c.Name == ob.Check {
				command = c.Run + " " + shellQuote(ob.Path)
			}
		}
		var expect string
		for _, w := range ev.Witnesses {
			if w.Path == ob.Path {
				expect = w.Expect
			}
		}
		r, err := b.replayExec(ctx, "/bin/sh", "-c", command)
		if err != nil {
			if ie := b.s.Err(); ie != nil {
				return ie
			}
			return err
		}
		log := []byte(fmt.Sprintf("command: %s\nstatus: %d\nstdout:\n%s\nstderr:\n%s", command, r.status, r.stdout, r.stderr))
		name := "replay-" + ob.Path + ".log"
		artifacts[name] = log
		ev.Replays = append(ev.Replays, project.ReplayRecord{
			Path: ob.Path, Check: ob.Check, Command: command, Status: r.status, Observed: r.stdout,
			Match: r.status == 0 && r.stdout == expect, Log: replayRef(name, log),
		})
	}
	if tree, err := snapshotTree(b.repo, b.Start, b.Excluded); err != nil {
		return err
	} else if tree != pass.Tree {
		fail(&project.ReplayRefusal{Subject: "candidate", Reason: "the candidate changed while the replay ran"})
		return nil
	}
	if ref := project.ReplayResults(ev, spec); ref != nil {
		name, out := replayRefusalItem(ref)
		for _, rec := range ev.Replays {
			if rec.Path == ref.Subject {
				for _, w := range ev.Witnesses {
					if w.Path == rec.Path {
						out += fmt.Sprintf("\ncommand: %s\nexit status: %d\nobserved stdout: %q\nexpected (witness expectText plus newline): %q", rec.Command, rec.Status, rec.Observed, w.Expect)
					}
				}
			}
		}
		replayFailure(pass, name, "replay "+b.Slug, out)
		return nil
	}
	dir := filepath.Join(b.Root, filepath.FromSlash(b.replayEvidenceDir()))
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := project.WriteReplayEvidence(dir, ev, artifacts); err != nil {
		return err
	}
	manifest, err := os.ReadFile(filepath.Join(dir, project.ReplayManifestName))
	if err != nil {
		return err
	}
	b.ReplayEvidence, b.ReplayManifest = b.replayEvidenceDir(), project.SHA256Hex(manifest)
	return nil
}

// checkReplayEvidence refuses a commit unless the retained evidence is intact and matches the Intent,
// the saved tree and the effective checks (project.ResumeReplay).
func (b *Attempt) checkReplayEvidence(ctx context.Context, tree string) error {
	if !b.replayEnrolled() {
		return nil
	}
	refuse := func(reason string) error {
		return sys.Fail("candidate", "replay_evidence_refused", "replay evidence: "+reason, 1)
	}
	if b.ReplayManifest == "" || b.ReplayEvidence == "" {
		return refuse("no verified replay evidence is retained for the candidate")
	}
	tool, err := b.replayTool(ctx)
	if err != nil {
		if ie := b.s.Err(); ie != nil {
			return ie
		}
		return refuse("tool identity: " + err.Error())
	}
	_, _, ref := project.ResumeReplay(b.Root, b.Slug, tree, filepath.Join(b.Root, filepath.FromSlash(b.ReplayEvidence)), b.ReplayManifest, tool, b.Config)
	if ref != nil {
		return refuse(ref.Error())
	}
	return nil
}

func replayChecks(checks []project.Check) []project.ReplayCheck {
	out := make([]project.ReplayCheck, len(checks))
	for i, c := range checks {
		out[i] = project.ReplayCheck{Name: c.Name, Run: c.Run}
	}
	return out
}

func replayRef(name string, data []byte) project.ReplayRef {
	return project.ReplayRef{Name: name, SHA256: project.SHA256Hex(data)}
}

// replayExpect is the witness's expected observation: the final state's expectText and a newline.
func replayExpect(trace []byte) (string, error) {
	var doc struct {
		States []map[string]json.RawMessage `json:"states"`
	}
	if err := json.Unmarshal(trace, &doc); err != nil {
		return "", err
	}
	if len(doc.States) == 0 {
		return "", fmt.Errorf("the trace has no states")
	}
	var text string
	raw, ok := doc.States[len(doc.States)-1]["expectText"]
	if !ok {
		return "", fmt.Errorf("the final state has no expectText")
	}
	if err := json.Unmarshal(raw, &text); err != nil {
		return "", err
	}
	return text + "\n", nil
}

func regexpQuote(s string) string {
	var out strings.Builder
	for _, r := range s {
		if strings.ContainsRune(`\.+*?()|[]{}^$`, r) {
			out.WriteByte('\\')
		}
		out.WriteRune(r)
	}
	return out.String()
}
