package replay

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const id = "goal-loop-replay-20261211"
const models = "models:\n  shape: {executor: claude-code, model: claude-sonnet-5-5, effort: high}\n  build: {provider: chatgpt, model: gpt-6.1-terra, effort: medium}\n  review: {provider: chatgpt, model: gpt-6.1-terra, effort: medium}\n"

type Options struct{ Studio, Build, EUBuild, Lab, Workspace, Product string }
type Run struct {
	Case           string `json:"case"`
	Slug           string `json:"slug"`
	FilesAsked     int    `json:"files_asked"`
	FilesConverted int    `json:"files_converted"`
	Outcome        string `json:"outcome"`
	Reason         string `json:"reason"`
}
type Payload struct {
	ID             string            `json:"id"`
	Model          string            `json:"model"`
	Implementation map[string]string `json:"implementation"`
	Runs           []Run             `json:"runs"`
}

func cases() []Run {
	return []Run{{Case: "3a-run-1", Slug: "studio-tests-sandbox-3a"}, {Case: "3a-run-2", Slug: "studio-tests-sandbox-3a"}, {Case: "3a-eu", Slug: "studio-tests-sandbox-3a"}, {Case: "3b", Slug: "studio-tests-sandbox-3b"}, {Case: "4a", Slug: "studio-tests-sandbox-4a"}}
}

var filePattern = regexp.MustCompile("test/[^\\s`'\")]+_test\\.exs")

func asked(text string) []string {
	seen := map[string]bool{}
	var result []string
	for _, f := range filePattern.FindAllString(text, -1) {
		if !seen[f] {
			result = append(result, f)
			seen[f] = true
		}
	}
	return result
}
func outcome(b []byte) (string, string) {
	var raw struct {
		ExitCode *int            `json:"exit_code"`
		Branch   *string         `json:"branch"`
		Tree     *string         `json:"tree"`
		Checks   json.RawMessage `json:"checks"`
		Error    json.RawMessage `json:"error"`
	}
	invalid := func() (string, string) { return "stuck", "no build result: " + strings.TrimSpace(string(b)) }
	if json.Unmarshal(b, &raw) != nil || raw.ExitCode == nil || raw.Branch == nil || raw.Tree == nil || raw.Checks == nil || raw.Error == nil {
		return invalid()
	}
	var checks []json.RawMessage
	if json.Unmarshal(raw.Checks, &checks) != nil || checks == nil {
		return invalid()
	}
	if string(raw.Error) == "null" {
		if *raw.ExitCode == 0 {
			return "green", fmt.Sprintf("all %d checks passed", len(checks))
		}
		return "stuck", ": "
	}
	var e struct {
		Kind    *string `json:"kind"`
		Message *string `json:"message"`
	}
	if json.Unmarshal(raw.Error, &e) != nil || e.Kind == nil || e.Message == nil {
		return invalid()
	}
	return "stuck", *e.Kind + ": " + *e.Message
}
func git(dir string, args ...string) ([]byte, error) {
	c := exec.Command("git", args...)
	c.Dir = dir
	out, err := c.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("git: %w: %s", err, out)
	}
	return out, nil
}
func converted(dir, start string, files []string) (int, error) {
	out, err := git(dir, "diff", "--name-only", "-z", start)
	if err != nil {
		return 0, err
	}
	changed := map[string]bool{}
	for _, f := range strings.Split(string(out), "\x00") {
		changed[f] = true
	}
	n := 0
	for _, f := range files {
		if changed[f] {
			n++
		}
	}
	return n, nil
}
func document(product, body string) map[string]any {
	return map[string]any{"schema_version": 1, "id": id + "-report", "visibility": "project", "product_id": product, "kind": "note", "title": "Goal loop replay report", "summary": "Replay of Studio test builds", "body": body, "status": "recorded", "actor": "kogen-build-replay", "sources": []string{}}
}
func labRun(now time.Time) map[string]any {
	return map[string]any{"id": id, "kind": "experiment", "tested": "gpt-6.1-terra/medium, kogen-loop 578c35cf and kogen-build bfba2e3a", "executed_at": now.UTC().Format(time.RFC3339), "result": map[string]any{"kind": "document", "scope": "project", "id": id + "-report", "revision": 1}, "actor": "kogen-build-replay", "sources": []string{}}
}
func lab(exe string, input any, args ...string) error {
	c := exec.Command(exe, args...)
	if input != nil {
		b, err := json.Marshal(input)
		if err != nil {
			return err
		}
		c.Stdin = bytes.NewReader(b)
	}
	out, err := c.CombinedOutput()
	if err != nil {
		return fmt.Errorf("lab: %w: %s", err, out)
	}
	return nil
}
func Execute(o Options) ([]byte, error) {
	studio, err := filepath.EvalSymlinks(o.Studio)
	if err != nil {
		return nil, err
	}
	studio, err = filepath.Abs(studio)
	if err != nil {
		return nil, err
	}
	temp, err := filepath.EvalSymlinks(os.TempDir())
	if err != nil {
		return nil, err
	}
	temp, err = filepath.Abs(temp)
	if err != nil {
		return nil, err
	}
	rel, err := filepath.Rel(studio, temp)
	if err != nil {
		return nil, err
	}
	if rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(os.PathSeparator))) {
		temp = filepath.Dir(studio)
	}
	root, err := os.MkdirTemp(temp, "kogen-build-replay-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(root)
	p := Payload{ID: id, Model: "gpt-6.1-terra/medium", Implementation: map[string]string{"kogen-loop": "578c35cf", "kogen-build": "bfba2e3a"}, Runs: cases()}
	for i := range p.Runs {
		r := &p.Runs[i]
		dir := filepath.Join(root, r.Case)
		fmt.Fprintln(os.Stderr, "Replaying", r.Case)
		if out, err := exec.Command("cp", "-a", o.Studio, dir).CombinedOutput(); err != nil {
			return nil, fmt.Errorf("copy: %w: %s", err, out)
		}
		head, err := git(dir, "rev-parse", "HEAD")
		if err != nil {
			return nil, err
		}
		text, err := os.ReadFile(filepath.Join(dir, ".kogen", "intents", r.Slug, "intent.md"))
		if err != nil {
			return nil, err
		}
		files := asked(string(text))
		r.FilesAsked = len(files)
		local := filepath.Join(dir, ".kogen", "local")
		if err := os.MkdirAll(local, 0755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(filepath.Join(local, "models.yaml"), []byte(models), 0644); err != nil {
			return nil, err
		}
		exe := o.Build
		if r.Case == "3a-eu" {
			exe = o.EUBuild
		}
		c := exec.Command(exe, "build", "--project", dir, "--slug", r.Slug)
		c.Stderr = os.Stderr
		out, _ := c.Output()
		r.Outcome, r.Reason = outcome(out)
		r.FilesConverted, err = converted(dir, strings.TrimSpace(string(head)), files)
		if err != nil {
			return nil, err
		}
	}
	b, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	if err = lab(o.Lab, document(o.Product, string(b)), "--workspace", o.Workspace, "document", "add", "--file", "-"); err != nil {
		return nil, err
	}
	if err = lab(o.Lab, labRun(time.Now()), "--workspace", o.Workspace, "lab", "run", "add", o.Product, "--file", "-"); err != nil {
		return nil, err
	}
	if err = lab(o.Lab, nil, "--workspace", o.Workspace, "lab", "run", "show", o.Product, id); err != nil {
		return nil, err
	}
	return b, nil
}
